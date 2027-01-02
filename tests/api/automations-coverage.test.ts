/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { BASE_URL } from "../helpers/env";
import { admin, uniqueKey, type TestUser } from "../helpers/users";
import { user } from "./integrations-fixtures";

/**
 * Automations coverage (WL-32): every trigger, condition, action and step type, and every
 * run status, run end to end against the dev server. Time triggers and waits are moved
 * along by the cron endpoint, with the run's wake-up time set in the past.
 */

/** A local receiver for webhook actions and chat channels (127.0.0.1 is allowed outside production). */
function receiver() {
  const hits: string[] = [];
  let code = 200;
  const server: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      hits.push(body);
      res.writeHead(code).end(code < 300 ? "ok" : "nope");
    });
  });
  return {
    hits,
    setStatus: (c: number) => (code = c),
    start: () => new Promise<string>((ok) => server.listen(0, "127.0.0.1", () => ok(`http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`))),
    stop: () => new Promise<void>((ok) => server.close(() => ok())),
  };
}

const DB_URL = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

describe("automations coverage", () => {
  let owner: TestUser;
  let dev: TestUser;
  let key: string;
  let projectId: string;
  let st: Record<string, string>;
  let taskType: string;
  let labelA: string;
  let labelB: string;
  const rx = receiver();
  let hookUrl = "";

  const until = async <T>(fn: () => Promise<T | null | undefined | false>, ms = 20_000): Promise<T> => {
    const t0 = Date.now();
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (Date.now() - t0 > ms) throw new Error("timed out waiting");
      await new Promise((r) => setTimeout(r, 300));
    }
  };
  const trig = (trigger: any) => ({ id: "trigger_1", type: "trigger", position: { x: 0, y: 0 }, trigger });
  const act = (id: string, action: any, y = 160) => ({ id, type: "action", position: { x: 0, y }, action });
  const node = (id: string, type: string, extra: any, y = 160) => ({ id, type, position: { x: 0, y }, ...extra });
  const edge = (source: string, target: string, sourceHandle: string | null = null) => ({ id: `${source}-${target}-${sourceHandle ?? "n"}`, source, target, sourceHandle });
  const mark = (id: string, text: string, y = 320) => act(id, { kind: "comment", text }, y);
  /** trigger → one comment step: the smallest flow that shows a trigger fired. */
  const simple = (trigger: any, text: string) => ({ nodes: [trig(trigger), mark("m", text, 160)], edges: [edge("trigger_1", "m")] });

  const newTicket = async (title: string, extra: Record<string, unknown> = {}) => {
    const r = await owner.api.post(`/projects/${key}/items`, { title, type_id: taskType, status_id: st.todo, ...extra });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.item as { id: string; number: number; version: number };
  };
  const edit = async (id: string, patch: Record<string, unknown>) => {
    // GET /items/:id is a short lookup without the version, so read it from the table.
    const cur = await admin.from("work_items").select("version").eq("id", id).single();
    const r = await owner.api.patch(`/items/${id}`, { version: cur.data!.version, ...patch });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
  };
  const flow = async (name: string, graph: any) => {
    const c = await owner.api.post(`/projects/${key}/automations`, { name, graph });
    expect(c.status, `${name}: ${JSON.stringify(c.body)}`).toBe(201);
    const e = await owner.api.patch(`/automations/${c.body.flow.id}`, { version: c.body.flow.version, enabled: true });
    expect(e.status, JSON.stringify(e.body)).toBe(200);
    return { ...c.body, flow: e.body.flow } as { flow: { id: string; version: number }; webhook_token: string | null };
  };
  const off = async (f: { id: string }) => {
    const cur = await owner.api.get(`/automations/${f.id}`);
    await owner.api.patch(`/automations/${f.id}`, { version: cur.body.flow.version, enabled: false });
  };
  const runOf = (ruleId: string, itemId: string | null, status?: string) => {
    let q = admin.from("automation_runs").select("id,status,error,attempts,current_node,context").eq("rule_id", ruleId);
    q = itemId ? q.eq("item_id", itemId) : q.is("item_id", null);
    if (status) q = q.eq("status", status);
    return q.order("created_at", { ascending: false }).limit(1);
  };
  const waitRun = (ruleId: string, itemId: string | null, status = "done") => until(async () => (await runOf(ruleId, itemId, status)).data?.[0]);
  const comments = async (itemId: string) => ((await admin.from("comments").select("body_text").eq("work_item_id", itemId)).data ?? []).map((c) => c.body_text as string);
  /** The cron job: time triggers, due runs, waits and retries. */
  const cron = async () => {
    const r = await fetch(`${BASE_URL}/api/v1/cron/notifications`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
    expect(r.status).toBe(200);
  };
  /** Pretend the time a run sleeps until has come: its wake-up time, its waits and any approval deadline are moved into the past. */
  const wake = async (runId: string) => {
    const past = new Date(Date.now() - 1000).toISOString();
    const row = (await admin.from("automation_runs").select("context").eq("id", runId).single()).data as { context: any } | null;
    const ctx = row?.context ?? {};
    if (ctx.waits) for (const k of Object.keys(ctx.waits)) ctx.waits[k] = new Date(Date.now() - 40 * 86400_000).toISOString();
    await admin.from("automation_approvals").update({ expires_at: past } as never).eq("run_id", runId).eq("status", "pending");
    await admin.from("automation_runs").update({ context: ctx, next_attempt_at: past, wait_until: past } as never).eq("id", runId);
  };

  beforeAll(async () => {
    [owner, dev] = await Promise.all([user("owner", "acov-owner"), user("member", "acov-dev")]);
    key = uniqueKey("AC");
    const p = await owner.api.post("/projects", { key, name: `Coverage ${key}`, visibility: "private", method: "scrum" });
    expect(p.status, JSON.stringify(p.body)).toBe(201);
    projectId = p.body.project.id;
    expect((await owner.api.post(`/projects/${key}/members`, { user_id: dev.id, role: "member" })).status).toBe(201);
    const meta = await owner.api.get(`/projects/${key}/items/meta`);
    const byName = (n: string) => meta.body.statuses.find((s: any) => s.name === n)?.id;
    st = { todo: byName("To do") ?? meta.body.statuses[0].id, progress: byName("In progress"), done: byName("Done") };
    taskType = meta.body.types.find((t: any) => t.name === "Task")?.id ?? meta.body.types[0].id;
    const labels = await admin.from("labels").insert([{ project_id: projectId, name: "cov-a" }, { project_id: projectId, name: "cov-b" }] as never).select("id,name");
    labelA = labels.data!.find((l: any) => l.name === "cov-a")!.id;
    labelB = labels.data!.find((l: any) => l.name === "cov-b")!.id;
    hookUrl = await rx.start();
  });
  afterAll(async () => {
    await rx.stop();
  });

  it("every change trigger starts its flow: updated, status, assigned, comment, sub-tasks done, form, pull request", async () => {
    const f = {
      updated: await flow("cov updated", simple({ kind: "item.updated", fields: ["priority"] }, "T:updated")),
      status: await flow("cov status", simple({ kind: "status.changed", toCategory: "done" }, "T:status")),
      assigned: await flow("cov assigned", simple({ kind: "item.assigned", assigneeIds: [dev.id] }, "T:assigned")),
      commented: await flow("cov commented", simple({ kind: "item.commented" }, "T:commented")),
      subtasks: await flow("cov subtasks", simple({ kind: "subtasks.done" }, "T:subtasks")),
      form: await flow("cov form", simple({ kind: "form.submitted" }, "T:form")),
      pr: await flow("cov pr", simple({ kind: "pr.activity", prState: "merged" }, "T:pr")),
    };

    const a = await newTicket("Change triggers");
    await edit(a.id, { priority: "high" });
    await waitRun(f.updated.flow.id, a.id);
    await edit(a.id, { assignee_id: dev.id });
    await waitRun(f.assigned.flow.id, a.id);
    expect((await owner.api.post(`/items/${a.id}/comments`, { body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "A person's comment" }] }] } })).status).toBeLessThan(300);
    await waitRun(f.commented.flow.id, a.id);
    await edit(a.id, { status_id: st.done });
    await waitRun(f.status.flow.id, a.id);
    // Comments written by these flows start "comment added" too; a flow that answers its own comment is stopped as a loop.

    // Sub-tasks done: runs on the parent once its last open sub-task is done.
    const parent = await newTicket("Parent");
    const k1 = await newTicket("Child one", { parent_id: parent.id });
    const k2 = await newTicket("Child two", { parent_id: parent.id });
    await edit(k1.id, { status_id: st.done });
    await new Promise((r) => setTimeout(r, 1500));
    expect((await runOf(f.subtasks.flow.id, parent.id, "done")).data ?? []).toHaveLength(0);
    await edit(k2.id, { status_id: st.done });
    await waitRun(f.subtasks.flow.id, parent.id);

    // A form response that becomes a ticket.
    const form = await admin.from("forms").insert({ title: "Cov form", created_by: owner.id } as never).select("id").single();
    const top = (await admin.from("work_items").select("number").eq("project_id", projectId).order("number", { ascending: false }).limit(1)).data?.[0]?.number ?? 0;
    const fromForm = await admin.from("work_items").insert({ project_id: projectId, number: top + 100000, rank: "zzzz", title: "From a form", type_id: taskType, status_id: st.todo, reporter_id: owner.id, form_id: form.data!.id } as never).select("id").single();
    expect(fromForm.error).toBeNull();
    await cron(); // changes made straight in the database wait for the next cron run
    await waitRun(f.form.flow.id, fromForm.data!.id);

    // A pull request merged (GitHub and Bitbucket write a "github" history row on the ticket).
    const pr = await newTicket("Has a pull request");
    await admin.from("activity_log").insert({ action: "github", entity_type: "work_item", entity_id: pr.id, work_item_id: pr.id, project_id: projectId, after: { kind: "pull_request", state: "opened", title: "Fix" } } as never);
    await admin.from("activity_log").insert({ action: "github", entity_type: "work_item", entity_id: pr.id, work_item_id: pr.id, project_id: projectId, after: { kind: "pull_request", state: "merged", title: "Fix" } } as never);
    await cron();
    await waitRun(f.pr.flow.id, pr.id);
    const prRuns = (await admin.from("automation_runs").select("id").eq("rule_id", f.pr.flow.id).eq("item_id", pr.id).neq("status", "skipped")).data ?? [];
    expect(prRuns).toHaveLength(1); // "opened" didn't match "merged"

    for (const x of Object.values(f)) await off(x.flow);
  });

  it("sprint started and completed start their flows; move to sprint and move unfinished work", async () => {
    const s1 = (await admin.from("sprints").insert({ project_id: projectId, name: "Cov 1", state: "planned" } as never).select("id").single()).data!.id;
    const s2 = (await admin.from("sprints").insert({ project_id: projectId, name: "Cov 2", state: "planned" } as never).select("id").single()).data!.id;
    const started = await flow("cov sprint started", { nodes: [trig({ kind: "sprint.started" }), act("n", { kind: "notify", people: [{ kind: "user", userId: owner.id }], message: "Sprint {{sprint.name}} started" })], edges: [edge("trigger_1", "n")] });
    const completed = await flow("cov sprint completed", {
      nodes: [trig({ kind: "sprint.completed" }), act("mv", { kind: "move_unfinished" })],
      edges: [edge("trigger_1", "mv")],
    });
    const mover = await flow("cov move sprint", {
      nodes: [trig({ kind: "item.created" }), node("c", "condition", { conditions: { match: "all", rules: [{ kind: "field", field: "title", op: "contains", value: "into the sprint" }] } }), act("mv", { kind: "move_sprint", mode: "active" }, 320)],
      edges: [edge("trigger_1", "c"), edge("c", "mv")],
    });
    expect((await admin.from("sprints").update({ state: "active" } as never).eq("id", s1)).error).toBeNull();
    await cron();
    await waitRun(started.flow.id, null);

    const t = await newTicket("Put me into the sprint");
    await waitRun(mover.flow.id, t.id);
    expect((await admin.from("work_items").select("sprint_id").eq("id", t.id).single()).data?.sprint_id).toBe(s1);

    // Closed straight in the table, so the tickets are still in the sprint for the flow to move.
    expect((await admin.from("sprints").update({ state: "closed" } as never).eq("id", s1)).error).toBeNull();
    await cron();
    await waitRun(completed.flow.id, null);
    expect((await admin.from("work_items").select("sprint_id").eq("id", t.id).single()).data?.sprint_id).toBe(s2);
    for (const x of [started, completed, mover]) await off(x.flow);
  });

  it("time triggers run from the cron job: due soon, overdue, not changed for a while, schedule", async () => {
    const day = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
    const dueSoon = await flow("cov due soon", simple({ kind: "due.soon", before: { amount: 3, unit: "days" } }, "T:due"));
    const overdue = await flow("cov overdue", simple({ kind: "item.overdue" }, "T:overdue"));
    const stale = await flow("cov stale", simple({ kind: "item.stale", days: 2 }, "T:stale"));
    const hourly = await flow("cov hourly", { nodes: [trig({ kind: "schedule", every: "hour" }), act("n", { kind: "notify", people: [{ kind: "user", userId: owner.id }], message: "Hourly check" })], edges: [edge("trigger_1", "n")] });

    const soon = await newTicket("Due soon", { due_date: day(2) });
    const late = await newTicket("Late", { due_date: day(-3) });
    const old = await newTicket("Old");
    // Age "Old" without an edit: straight in the database, with the table's triggers off for this one change.
    const c = new pg.Client({ connectionString: DB_URL });
    await c.connect();
    try {
      await c.query("begin");
      await c.query("set local session_replication_role = replica");
      await c.query("update public.work_items set updated_at = now() - interval '5 days' where id = $1", [old.id]);
      await c.query("commit");
    } finally {
      await c.end();
    }

    await cron();
    await waitRun(dueSoon.flow.id, soon.id);
    await waitRun(overdue.flow.id, late.id);
    await waitRun(stale.flow.id, old.id);
    await waitRun(hourly.flow.id, null);
    // Each fires once per ticket and slot, not on every cron run.
    await cron();
    expect((await admin.from("automation_runs").select("id").eq("rule_id", overdue.flow.id).eq("item_id", late.id)).data).toHaveLength(1);
    expect((await admin.from("automation_runs").select("id").eq("rule_id", hourly.flow.id)).data).toHaveLength(1);
    for (const x of [dueSoon, overdue, stale, hourly]) await off(x.flow);
  });

  it("every ticket action works in one run", async () => {
    const f = await flow("cov all actions", {
      nodes: [
        trig({ kind: "item.created" }),
        node("c", "condition", { conditions: { match: "all", rules: [{ kind: "field", field: "title", op: "contains", value: "all actions" }] } }),
        act("a1", { kind: "set_status", statusId: st.progress }, 320),
        act("a2", { kind: "assign", mode: "user", userId: dev.id }, 480),
        act("a3", { kind: "set_priority", priority: "urgent" }, 640),
        act("a4", { kind: "set_due_date", mode: "in_days", days: 3 }, 800),
        act("a5", { kind: "set_field", field: "points", value: 5 }, 960),
        act("a6", { kind: "add_labels", labelIds: [labelA, labelB] }, 1120),
        act("a7", { kind: "remove_labels", labelIds: [labelB] }, 1280),
        act("a8", { kind: "add_watchers", people: [{ kind: "user", userId: dev.id }] }, 1440),
        act("a9", { kind: "comment", text: "Done by {{flow.name}}" }, 1600),
        act("a10", { kind: "create_item", title: "Follow-up for {{ticket.key}}", asSubtask: true }, 1760),
        act("a11", { kind: "notify", people: [{ kind: "assignee" }], message: "Look at {{ticket.key}}" }, 1920),
        act("a12", { kind: "webhook", url: hookUrl }, 2080),
      ],
      edges: [edge("trigger_1", "c"), edge("c", "a1"), ...Array.from({ length: 11 }, (_, i) => edge(`a${i + 1}`, `a${i + 2}`))],
    });
    const t = await newTicket("Run all actions please");
    const run = await waitRun(f.flow.id, t.id);
    const row = (await admin.from("work_items").select("status_id,assignee_id,priority,due_date,story_points").eq("id", t.id).single()).data as any;
    expect(row.status_id).toBe(st.progress);
    expect(row.assignee_id).toBe(dev.id);
    expect(row.priority).toBe("urgent");
    expect(row.due_date).toBe(new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10));
    expect(Number(row.story_points)).toBe(5);
    const labels = ((await admin.from("work_item_labels").select("label_id").eq("work_item_id", t.id)).data ?? []).map((l) => l.label_id);
    expect(labels).toEqual([labelA]);
    expect(((await admin.from("watchers").select("user_id").eq("work_item_id", t.id)).data ?? []).map((w) => w.user_id)).toContain(dev.id);
    expect(await comments(t.id)).toContain("Done by cov all actions");
    const sub = (await admin.from("work_items").select("title").eq("parent_id", t.id)).data ?? [];
    expect(sub[0]?.title).toMatch(/^Follow-up for /);
    expect(((await admin.from("notifications").select("kind").eq("user_id", dev.id).eq("entity_id", t.id)).data ?? []).map((n) => n.kind)).toContain("automation_message");
    expect(rx.hits.some((h) => JSON.parse(h).event === "automation.webhook")).toBe(true);
    const steps = (await admin.from("automation_run_steps").select("status").eq("run_id", run.id)).data ?? [];
    expect(steps.filter((s) => s.status === "done").length).toBeGreaterThanOrEqual(13);
    await off(f.flow);
  });

  it("posts to a chat channel", async () => {
    const ch = await owner.api.post("/channels", { project: key, kind: "webhook", name: "Cov receiver", url: hookUrl, events: ["ticket.created"] });
    expect(ch.status, JSON.stringify(ch.body)).toBe(201);
    const f = await flow("cov channel", {
      nodes: [trig({ kind: "item.created" }), node("c", "condition", { conditions: { match: "all", rules: [{ kind: "field", field: "title", op: "contains", value: "tell the channel" }] } }), act("p", { kind: "post_channel", channelId: ch.body.channel.id, message: "New: {{ticket.key}}" }, 320)],
      edges: [edge("trigger_1", "c"), edge("c", "p")],
    });
    const t = await newTicket("Please tell the channel");
    await waitRun(f.flow.id, t.id);
    await cron(); // channel messages go out through the delivery queue
    await until(async () => rx.hits.some((h) => h.includes("New:") && h.includes(`${key}-${t.number}`)));
    await off(f.flow);
  });

  it("conditions: field, changed from and to, who changed it, and WQL; if/else takes each path", async () => {
    const f = await flow("cov conditions", {
      nodes: [
        trig({ kind: "item.updated" }),
        node("c1", "condition", { conditions: { match: "all", rules: [{ kind: "changed", field: "priority", to: "high" }, { kind: "actor", is: "person" }, { kind: "wql", query: `project = ${key} AND priority = high` }] } }),
        node("b", "branch", { conditions: { match: "any", rules: [{ kind: "field", field: "title", op: "contains", value: "yes path" }] } }, 320),
        mark("y", "went yes", 480),
        mark("n", "went no", 480),
      ],
      edges: [edge("trigger_1", "c1"), edge("c1", "b"), edge("b", "y", "yes"), edge("b", "n", "no")],
    });
    const yes = await newTicket("Take the yes path");
    const no = await newTicket("Take the other one");
    await edit(yes.id, { priority: "low" }); // not "to high": skipped
    await waitRun(f.flow.id, yes.id, "skipped");
    await edit(yes.id, { priority: "high" });
    await edit(no.id, { priority: "high" });
    await waitRun(f.flow.id, yes.id);
    await waitRun(f.flow.id, no.id);
    expect(await comments(yes.id)).toContain("went yes");
    expect(await comments(yes.id)).not.toContain("went no");
    expect(await comments(no.id)).toContain("went no");
    await off(f.flow);

    // "Who changed it": a flow's own change doesn't pass "a person changed it".
    const byPerson = await flow("cov actor", simple({ kind: "item.updated", fields: ["priority"] }, "person changed it"));
    const g = await owner.api.get(`/automations/${byPerson.flow.id}`);
    const graph = g.body.flow.graph;
    graph.nodes.push(node("c", "condition", { conditions: { match: "all", rules: [{ kind: "actor", is: "person" }] } }, 160));
    graph.edges = [edge("trigger_1", "c"), edge("c", "m")];
    expect((await owner.api.patch(`/automations/${byPerson.flow.id}`, { version: g.body.flow.version, graph })).status).toBe(200);
    const setter = await flow("cov setter", { nodes: [trig({ kind: "item.created" }), act("p", { kind: "set_priority", priority: "low" })], edges: [edge("trigger_1", "p")] });
    const t = await newTicket("Changed by a flow");
    await waitRun(setter.flow.id, t.id);
    await waitRun(byPerson.flow.id, t.id, "skipped");
    for (const x of [byPerson, setter]) await off(x.flow);
  });

  it("wait steps: for a time, and until the ticket matches", async () => {
    const timed = await flow("cov wait time", {
      nodes: [trig({ kind: "item.created" }), node("c", "condition", { conditions: { match: "all", rules: [{ kind: "field", field: "title", op: "contains", value: "wait a bit" }] } }), node("w", "wait", { wait: { mode: "duration", amount: 30, unit: "minutes" } }, 320), mark("m", "after the wait", 480)],
      edges: [edge("trigger_1", "c"), edge("c", "w"), edge("w", "m")],
    });
    const until2 = await flow("cov wait until", {
      nodes: [
        trig({ kind: "item.created" }),
        node("c", "condition", { conditions: { match: "all", rules: [{ kind: "field", field: "title", op: "contains", value: "wait for high" }] } }),
        node("w", "wait", { wait: { mode: "condition", conditions: { match: "all", rules: [{ kind: "field", field: "priority", op: "is", value: "high" }] }, timeoutHours: 24 } }, 320),
        mark("m", "it became high", 480),
        mark("x", "gave up", 480),
      ],
      edges: [edge("trigger_1", "c"), edge("c", "w"), edge("w", "m"), edge("w", "x", "timeout")],
    });
    const a = await newTicket("Please wait a bit");
    const waiting = await waitRun(timed.flow.id, a.id, "waiting");
    expect(await comments(a.id)).not.toContain("after the wait");
    await wake(waiting.id);
    await cron();
    await waitRun(timed.flow.id, a.id);
    expect(await comments(a.id)).toContain("after the wait");

    const b = await newTicket("Please wait for high");
    await waitRun(until2.flow.id, b.id, "waiting");
    await edit(b.id, { priority: "high" });
    await cron();
    await waitRun(until2.flow.id, b.id);
    expect(await comments(b.id)).toContain("it became high");

    // Timed out: the Timeout path.
    const c = await newTicket("Also wait for high");
    await edit(c.id, { title: "Also wait for high please" });
    const cw = await waitRun(until2.flow.id, c.id, "waiting");
    await wake(cw.id);
    await cron();
    await waitRun(until2.flow.id, c.id);
    expect(await comments(c.id)).toContain("gave up");
    for (const x of [timed, until2]) await off(x.flow);
  });

  it("an approval that nobody answers takes the Timed out path", async () => {
    const f = await flow("cov approval timeout", {
      nodes: [
        trig({ kind: "item.created" }),
        node("c", "condition", { conditions: { match: "all", rules: [{ kind: "field", field: "title", op: "contains", value: "needs a yes" }] } }),
        node("ap", "approval", { approval: { approver: { kind: "user", userId: dev.id }, question: "OK?", timeoutHours: 1 } }, 320),
        mark("y", "approved", 480),
        mark("n", "rejected", 480),
        mark("t", "timed out", 480),
      ],
      edges: [edge("trigger_1", "c"), edge("c", "ap"), edge("ap", "y", "approved"), edge("ap", "n", "rejected"), edge("ap", "t", "timeout")],
    });
    const t = await newTicket("This needs a yes");
    const w = await waitRun(f.flow.id, t.id, "waiting");
    await wake(w.id);
    await cron();
    await waitRun(f.flow.id, t.id);
    expect(await comments(t.id)).toEqual(expect.arrayContaining(["timed out"]));
    const ap = (await admin.from("automation_approvals").select("status").eq("run_id", w.id)).data?.[0];
    expect(ap?.status).toBe("expired");
    await off(f.flow);
  });

  it("run statuses: a failed step, a retry that works, a cancelled wait, and an end step", async () => {
    rx.setStatus(404); // 404, 410, 401 and 403 are final; other errors are tried again later
    const f = await flow("cov fails", {
      nodes: [trig({ kind: "item.created" }), node("c", "condition", { conditions: { match: "all", rules: [{ kind: "field", field: "title", op: "contains", value: "call out" }] } }), act("h", { kind: "webhook", url: hookUrl }, 320), node("e", "end", {}, 480)],
      edges: [edge("trigger_1", "c"), edge("c", "h"), edge("h", "e")],
    });
    const t = await newTicket("Please call out");
    const failed = await waitRun(f.flow.id, t.id, "failed");
    expect(failed.error).toBeTruthy();
    rx.setStatus(200);
    const retry = await owner.api.post(`/automations/runs/${failed.id}`, { action: "retry" });
    expect(retry.status, JSON.stringify(retry.body)).toBeLessThan(300);
    await cron();
    await waitRun(f.flow.id, t.id);
    await off(f.flow);

    // A server error is retried by itself later.
    rx.setStatus(503);
    const again = await flow("cov transient", {
      nodes: [trig({ kind: "item.created" }), node("c", "condition", { conditions: { match: "all", rules: [{ kind: "field", field: "title", op: "contains", value: "flaky" }] } }), act("h", { kind: "webhook", url: hookUrl }, 320)],
      edges: [edge("trigger_1", "c"), edge("c", "h")],
    });
    const u = await newTicket("A flaky call");
    const queued = await until(async () => (await admin.from("automation_runs").select("id,status,attempts").eq("rule_id", again.flow.id).eq("item_id", u.id).eq("status", "queued").gt("attempts", 0)).data?.[0]);
    expect(queued.attempts).toBeGreaterThan(0);
    rx.setStatus(200);
    await wake(queued.id);
    await cron();
    await waitRun(again.flow.id, u.id);
    await off(again.flow);

    // Cancel a run that's waiting.
    const waiter = await flow("cov cancel", {
      nodes: [trig({ kind: "item.created" }), node("c", "condition", { conditions: { match: "all", rules: [{ kind: "field", field: "title", op: "contains", value: "cancel me" }] } }), node("w", "wait", { wait: { mode: "duration", amount: 2, unit: "days" } }, 320)],
      edges: [edge("trigger_1", "c"), edge("c", "w")],
    });
    const v = await newTicket("Please cancel me");
    const w = await waitRun(waiter.flow.id, v.id, "waiting");
    expect((await owner.api.post(`/automations/runs/${w.id}`, { action: "cancel" })).status).toBeLessThan(300);
    await waitRun(waiter.flow.id, v.id, "cancelled");
    await off(waiter.flow);
  });

  it("a switched-off flow doesn't run", async () => {
    const f = await flow("cov on off", simple({ kind: "item.created" }, "on-off ran"));
    await off(f.flow);
    const t = await newTicket("While it's off");
    await new Promise((r) => setTimeout(r, 1500));
    expect((await runOf(f.flow.id, t.id)).data ?? []).toHaveLength(0);
  });
});

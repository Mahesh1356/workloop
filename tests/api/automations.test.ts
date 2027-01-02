/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, describe, expect, it } from "vitest";
import { BASE_URL } from "../helpers/env";
import { admin, makeApi, uniqueKey, type TestUser } from "../helpers/users";
import { user } from "./integrations-fixtures";

/** Automations (WL-32): flows, the engine, loops, approvals, dry runs, manual runs, webhooks and templates. */
describe("automations", () => {
  let owner: TestUser;
  let dev: TestUser; // project member with the Developer role: no "Manage automations"
  let key: string;
  let projectId: string;
  let st: Record<string, string>;
  let taskType: string;

  const until = async <T>(fn: () => Promise<T | null | undefined | false>, ms = 15_000): Promise<T> => {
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
  const edge = (source: string, target: string, sourceHandle: string | null = null) => ({ id: `${source}-${target}`, source, target, sourceHandle });
  const newTicket = async (title: string, extra: Record<string, unknown> = {}) => {
    const r = await owner.api.post(`/projects/${key}/items`, { title, type_id: taskType, status_id: st.todo, ...extra });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.item as { id: string; number: number; version: number };
  };
  const flow = async (name: string, graph: any, enable = true) => {
    const c = await owner.api.post(`/projects/${key}/automations`, { name, graph });
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    expect(c.body.flow.enabled).toBe(false);
    if (!enable) return c.body;
    const e = await owner.api.patch(`/automations/${c.body.flow.id}`, { version: c.body.flow.version, enabled: true });
    expect(e.status, JSON.stringify(e.body)).toBe(200);
    return { ...c.body, flow: e.body.flow };
  };
  const off = async (f: { id: string }) => {
    const cur = await owner.api.get(`/automations/${f.id}`);
    await owner.api.patch(`/automations/${f.id}`, { version: cur.body.flow.version, enabled: false });
  };

  beforeAll(async () => {
    [owner, dev] = await Promise.all([user("owner", "aowner"), user("member", "adev")]);
    key = uniqueKey("AU");
    const p = await owner.api.post("/projects", { key, name: `Automations ${key}`, visibility: "private", method: "kanban" });
    expect(p.status).toBe(201);
    projectId = p.body.project.id;
    expect((await owner.api.post(`/projects/${key}/members`, { user_id: dev.id, role: "member" })).status).toBe(201);
    const meta = await owner.api.get(`/projects/${key}/items/meta`);
    const byName = (n: string) => meta.body.statuses.find((s: any) => s.name === n)?.id;
    st = { todo: byName("To do") ?? meta.body.statuses[0].id, progress: byName("In progress"), review: byName("In review"), done: byName("Done") };
    taskType = meta.body.types.find((t: any) => t.name === "Task")?.id ?? meta.body.types[0].id;
  });

  it("only people with Manage automations change flows; everyone in the project can see them", async () => {
    const graph = { nodes: [trig({ kind: "item.created" }), act("a", { kind: "set_priority", priority: "low" })], edges: [edge("trigger_1", "a")] };
    const denied = await dev.api.post(`/projects/${key}/automations`, { name: "Nope", graph });
    expect(denied.status).toBe(403);
    const { flow: f } = await flow("Seen by all", graph, false);
    const list = await dev.api.get(`/projects/${key}/automations`);
    expect(list.status).toBe(200);
    expect(list.body.can_manage).toBe(false);
    expect(list.body.flows.map((x: any) => x.id)).toContain(f.id);
    expect((await dev.api.del(`/automations/${f.id}`)).status).toBe(403);
    expect((await owner.api.del(`/automations/${f.id}`)).status).toBe(200);
  });

  it("refuses flows with problems: ids from another project, cycles, missing settings", async () => {
    const bad = await owner.api.post(`/projects/${key}/automations`, {
      name: "Bad",
      graph: { nodes: [trig({ kind: "item.created" }), act("a", { kind: "set_status", statusId: "00000000-0000-4000-8000-000000000000" })], edges: [edge("trigger_1", "a")] },
    });
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body.error.details.problems)).toMatch(/isn't in this project/);
    const cycle = await owner.api.post(`/projects/${key}/automations`, {
      name: "Cycle",
      graph: {
        nodes: [trig({ kind: "item.created" }), act("a", { kind: "set_priority", priority: "low" }), act("b", { kind: "set_priority", priority: "high" }, 320)],
        edges: [edge("trigger_1", "a"), edge("a", "b"), edge("b", "a")],
      },
    });
    expect(cycle.status).toBe(400);
    expect(JSON.stringify(cycle.body.error.details.problems)).toMatch(/circle/);
    const noTime = await owner.api.post(`/projects/${key}/automations`, {
      name: "No time",
      graph: { nodes: [trig({ kind: "schedule", every: "day" }), act("a", { kind: "notify", people: [{ kind: "lead" }], message: "hi" })], edges: [edge("trigger_1", "a")] },
    });
    expect(noTime.status).toBe(400);
  });

  it("tells people once per run, signed with the flow's name, and groups the run's changes", async () => {
    const { flow: f } = await flow("Auto assign", {
      nodes: [
        trig({ kind: "item.created" }),
        { id: "c", type: "condition", position: { x: 0, y: 160 }, conditions: { match: "all", rules: [{ kind: "field", field: "title", op: "contains", value: "hand over" }] } },
        act("a", { kind: "assign", mode: "user", userId: dev.id }, 320),
        act("b", { kind: "set_status", statusId: st.progress }, 480),
        act("m", { kind: "notify", people: [{ kind: "user", userId: dev.id }], message: "Please start on {{ticket.key}}" }, 640),
      ],
      edges: [edge("trigger_1", "c"), edge("c", "a"), edge("a", "b"), edge("b", "m")],
    });
    const t = await newTicket("Please hand over the launch notes");
    await until(async () => (await admin.from("automation_runs").select("status").eq("item_id", t.id).eq("rule_id", f.id).eq("status", "done")).data?.[0]);
    const mine = (await admin.from("notifications").select("kind,changes,actor_id,actor_label,actor_detail,run_id,title").eq("user_id", dev.id).eq("entity_id", t.id)).data ?? [];
    // One notice for the assignment and the status change, not one per step (and no second "assigned you").
    const ticketNotices = mine.filter((n) => n.kind !== "automation_message");
    expect(ticketNotices).toHaveLength(1);
    expect(ticketNotices[0]).toMatchObject({ kind: "assigned", changes: ["status"], actor_id: null, actor_label: "automation", actor_detail: "Auto assign" });
    expect(ticketNotices[0].run_id).toBeTruthy();
    // The flow's own message stays its own notice, and says who sent it.
    const msg = mine.find((n) => n.kind === "automation_message");
    expect(msg).toMatchObject({ actor_label: "automation", actor_detail: "Auto assign", title: `Please start on ${key}-${t.number}` });
    // The inbox gets the flow's name too.
    const inbox = await dev.api.get("/notifications?limit=20");
    const row = (inbox.body.notifications ?? inbox.body.items ?? []).find((n: any) => n.entity_id === t.id && n.kind === "assigned");
    expect(row).toMatchObject({ actor_label: "automation", actor_detail: "Auto assign", changes: ["status"] });
    await off(f);
  });

  it("runs on a new ticket as Workloop: history names the flow", async () => {
    const { flow: f } = await flow("Triage new tickets", {
      nodes: [
        trig({ kind: "item.created" }),
        { id: "c", type: "condition", position: { x: 0, y: 160 }, conditions: { match: "all", rules: [{ kind: "field", field: "title", op: "contains", value: "urgent" }] } },
        act("a", { kind: "set_priority", priority: "urgent" }, 320),
        act("b", { kind: "comment", text: "Marked urgent for {{ticket.key}} by {{flow.name}}" }, 480),
      ],
      edges: [edge("trigger_1", "c"), edge("c", "a"), edge("a", "b")],
    });
    const calm = await newTicket("A calm ticket");
    const hot = await newTicket("Something urgent broke");
    const item = await until(async () => {
      const r = await admin.from("work_items").select("priority").eq("id", hot.id).single();
      return r.data?.priority === "urgent" ? r.data : null;
    });
    expect(item.priority).toBe("urgent");
    const com = await until(async () => (await admin.from("comments").select("author_id,author_label,body_text,automation_rule_id").eq("work_item_id", hot.id)).data?.[0]);
    expect(com.author_id).toBeNull();
    expect(com.automation_rule_id).toBe(f.id);
    expect(com.body_text).toBe(`Marked urgent for ${key}-${hot.number} by Triage new tickets`);
    const hist = await admin.from("activity_log").select("actor_label,actor_detail,summary").eq("work_item_id", hot.id).eq("actor_label", "automation");
    expect(hist.data?.[0]?.actor_detail).toBe("Triage new tickets");
    // The calm ticket didn't match: a skipped run, nothing changed.
    const calmRun = await until(async () => (await admin.from("automation_runs").select("status").eq("item_id", calm.id).eq("rule_id", f.id)).data?.[0]);
    expect(calmRun.status).toBe("skipped");
    expect((await admin.from("work_items").select("priority").eq("id", calm.id).single()).data?.priority).toBe("none");
    // Runs show in the log with their steps.
    const runs = await owner.api.get(`/automations/${f.id}/runs`);
    expect(runs.status).toBe(200);
    const done = runs.body.runs.find((r: any) => r.item_id === hot.id);
    const detail = await dev.api.get(`/automations/runs/${done.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.steps.map((s: any) => s.status)).toEqual(["done", "done", "done"]);
    await off(f);
  });

  it("finds a loop between two flows, blocks it and tells admins", async () => {
    const a = await flow("Progress to review", {
      nodes: [trig({ kind: "status.changed", toStatusIds: [st.progress] }), act("a", { kind: "set_status", statusId: st.review })],
      edges: [edge("trigger_1", "a")],
    });
    const b = await flow("Review to progress", {
      nodes: [trig({ kind: "status.changed", toStatusIds: [st.review] }), act("a", { kind: "set_status", statusId: st.progress })],
      edges: [edge("trigger_1", "a")],
    });
    const t = await newTicket("Loop me");
    const r = await owner.api.patch(`/items/${t.id}`, { version: t.version, status_id: st.progress });
    expect(r.status).toBe(200);
    const blocked = await until(async () => (await admin.from("automation_runs").select("id,rule_id,error").eq("item_id", t.id).eq("status", "blocked")).data?.[0]);
    expect(blocked.error).toMatch(/loop/i);
    const rule = (await admin.from("automation_rules").select("health,health_detail").eq("id", blocked.rule_id).single()).data!;
    expect(rule.health).toBe("loop");
    const notice = await until(async () => (await admin.from("notifications").select("kind,title").eq("user_id", owner.id).eq("kind", "automation_loop")).data?.[0]);
    expect(notice.title).toMatch(/stopped a loop/);
    await off(a.flow);
    await off(b.flow);
  });

  it("dry run says what it would do and changes nothing", async () => {
    const { flow: f } = await flow(
      "Dry",
      { nodes: [trig({ kind: "item.created" }), act("a", { kind: "set_status", statusId: st.done }), act("b", { kind: "comment", text: "Done!" }, 320)], edges: [edge("trigger_1", "a"), edge("a", "b")] },
      false,
    );
    const t = await newTicket("Dry target");
    const r = await owner.api.post(`/automations/${f.id}/dry-run`, { item: `${key}-${t.number}` });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.steps.map((s: any) => s.summary)).toEqual([`Would move ${key}-${t.number} to Done`, "Would comment: Done!"]);
    expect((await admin.from("work_items").select("status_id").eq("id", t.id).single()).data?.status_id).toBe(st.todo);
    expect((await admin.from("comments").select("id").eq("work_item_id", t.id)).data).toHaveLength(0);
    expect((await dev.api.post(`/automations/${f.id}/dry-run`, {})).status).toBe(403);
  });

  it("runs by hand from a ticket, and waits for an approval", async () => {
    const { flow: f } = await flow("Ask before closing", {
      nodes: [
        trig({ kind: "manual" }),
        { id: "ap", type: "approval", position: { x: 0, y: 160 }, approval: { approver: { kind: "user", userId: dev.id }, question: "Close {{ticket.key}}?" } },
        act("yes", { kind: "set_status", statusId: st.done }, 320),
        act("no", { kind: "comment", text: "Rejected: {{approval.note}}" }, 320),
      ],
      edges: [edge("trigger_1", "ap"), edge("ap", "yes", "approved"), edge("ap", "no", "rejected")],
    });
    const t = await newTicket("Close me");
    const menu = await dev.api.get(`/items/${t.id}/automations`);
    expect(menu.body.manual.map((x: any) => x.id)).toContain(f.id);
    const run = await dev.api.post(`/items/${t.id}/automations`, { flow_id: f.id });
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    expect(run.body.status).toBe("waiting");
    const pending = await dev.api.get("/automations/approvals");
    const ap = pending.body.approvals.find((a: any) => a.item_id === t.id);
    expect(ap.question).toBe(`Close ${key}-${t.number}?`);
    const ans = await dev.api.post(`/automations/approvals/${ap.id}`, { decision: "approved", note: "ok" });
    expect(ans.status, JSON.stringify(ans.body)).toBe(200);
    expect(ans.body.run_status).toBe("done");
    expect((await admin.from("work_items").select("status_id,completed_at").eq("id", t.id).single()).data).toMatchObject({ status_id: st.done });
    expect((await dev.api.post(`/automations/approvals/${ap.id}`, { decision: "rejected" })).status).toBe(400);
    await off(f);
  });

  it("incoming webhook starts a flow with the body as smart values", async () => {
    const c = await flow("From webhook", { nodes: [trig({ kind: "webhook" }), act("a", { kind: "comment", text: "Deploy {{webhook.body.version}} finished" })], edges: [edge("trigger_1", "a")] });
    expect(c.webhook_token).toMatch(/^wl_hook_/);
    const t = await newTicket("Deploy ticket");
    const anon = makeApi();
    const r = await anon.post(`${BASE_URL}/api/v1/automations/hooks/${c.webhook_token}`, { ticket: `${key}-${t.number}`, version: "1.0.0" });
    expect(r.status, JSON.stringify(r.body)).toBe(202);
    const com = await until(async () => (await admin.from("comments").select("body_text").eq("work_item_id", t.id)).data?.[0]);
    expect(com.body_text).toBe("Deploy 1.0.0 finished");
    expect((await anon.post(`${BASE_URL}/api/v1/automations/hooks/wl_hook_${"x".repeat(32)}`, {})).status).toBe(404);
    await off(c.flow);
  });

  it("templates copy into the project as switched-off flows", async () => {
    const g = await owner.api.get("/automations/templates");
    expect(g.body.built_in.map((t: any) => t.key)).toEqual(expect.arrayContaining(["due_reminder", "stale_nudge", "approval_before_done"]));
    for (const k of ["due_reminder", "stale_nudge", "approval_before_done", "sprint_close_move", "monday_unassigned", "pr_merged_done"]) {
      const r = await owner.api.post(`/projects/${key}/automations/from-template`, { template: k });
      expect(r.status, `${k}: ${JSON.stringify(r.body)}`).toBe(201);
      expect(r.body.flow.enabled).toBe(false);
      expect(r.body.flow.template_key).toBe(k);
    }
    const labels = await admin.from("labels").select("name").eq("project_id", projectId);
    expect(labels.data?.map((l) => l.name)).toContain("stale");
    const saved = await owner.api.post(`/automations/${(await owner.api.get(`/projects/${key}/automations`)).body.flows[0].id}/template`, { name: "Our triage" });
    expect(saved.status).toBe(201);
    expect((await owner.api.get("/automations/templates")).body.saved.map((t: any) => t.name)).toContain("Our triage");
  });

  it("pausing the project stops flows from starting", async () => {
    const { flow: f } = await flow("Paused check", { nodes: [trig({ kind: "item.created" }), act("a", { kind: "set_priority", priority: "high" })], edges: [edge("trigger_1", "a")] });
    expect((await owner.api.patch(`/projects/${key}/automations/settings`, { paused: true })).status).toBe(200);
    const t = await newTicket("While paused");
    await new Promise((r) => setTimeout(r, 2500));
    expect((await admin.from("work_items").select("priority").eq("id", t.id).single()).data?.priority).toBe("none");
    expect((await owner.api.patch(`/projects/${key}/automations/settings`, { paused: false })).status).toBe(200);
    await off(f);
  });
  it("saves a new flow with only its trigger, but won't turn it on until it has a step", async () => {
    const c = await owner.api.post(`/projects/${key}/automations`, { name: "Empty", graph: { nodes: [trig({ kind: "item.created" })], edges: [] } });
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    const on = await owner.api.patch(`/automations/${c.body.flow.id}`, { version: c.body.flow.version, enabled: true });
    expect(on.status).toBe(400);
    expect(on.body.error.message).toMatch(/at least one step/);
    await owner.api.del(`/automations/${c.body.flow.id}`);
  });

  it("If / else takes the Yes or the No path, and a wait step waits", async () => {
    const { flow: f } = await flow("Sort by title", {
      nodes: [
        trig({ kind: "item.created" }),
        { id: "br", type: "branch", position: { x: 0, y: 160 }, conditions: { match: "all", rules: [{ kind: "field", field: "title", op: "contains", value: "bug" }] } },
        act("y", { kind: "set_priority", priority: "high" }, 320),
        act("n", { kind: "set_priority", priority: "low" }, 320),
        { id: "w", type: "wait", position: { x: 0, y: 480 }, wait: { mode: "duration", amount: 2, unit: "days" } },
        act("later", { kind: "comment", text: "Two days later" }, 640),
      ],
      edges: [edge("trigger_1", "br"), edge("br", "y", "yes"), edge("br", "n", "no"), edge("n", "w"), edge("w", "later")],
    });
    const yes = await newTicket("A bug in the login");
    const no = await newTicket("A new feature");
    const pri = (id: string, want: string) => until(async () => (await admin.from("work_items").select("priority").eq("id", id).single()).data?.priority === want);
    await pri(yes.id, "high");
    await pri(no.id, "low");
    // The No path goes on to the wait step: the run waits about two days, and the comment hasn't happened.
    const run = await until(async () => (await admin.from("automation_runs").select("status,wait_kind,wait_until").eq("item_id", no.id).eq("rule_id", f.id).eq("status", "waiting")).data?.[0]);
    const hours = (Date.parse(run.wait_until!) - Date.now()) / 3600_000;
    expect(hours).toBeGreaterThan(47);
    expect(hours).toBeLessThan(49);
    expect((await admin.from("comments").select("id").eq("work_item_id", no.id)).data).toHaveLength(0);
    // The Yes path ended after its step.
    expect((await admin.from("automation_runs").select("status").eq("item_id", yes.id).eq("rule_id", f.id).single()).data?.status).toBe("done");
    await off(f);
  });

  it("a rejected approval takes the Rejected path with the note as a smart value", async () => {
    const { flow: f } = await flow("Ask, then comment", {
      nodes: [
        trig({ kind: "manual" }),
        { id: "ap", type: "approval", position: { x: 0, y: 160 }, approval: { approver: { kind: "user", userId: dev.id }, question: "Ship {{ticket.key}}?" } },
        act("yes", { kind: "set_status", statusId: st.done }, 320),
        act("no", { kind: "comment", text: "Rejected: {{approval.note}}" }, 320),
      ],
      edges: [edge("trigger_1", "ap"), edge("ap", "yes", "approved"), edge("ap", "no", "rejected")],
    });
    const t = await newTicket("Ship me");
    expect((await dev.api.post(`/items/${t.id}/automations`, { flow_id: f.id })).body.status).toBe("waiting");
    const ap = (await dev.api.get("/automations/approvals")).body.approvals.find((a: any) => a.item_id === t.id);
    // Someone who wasn't asked and can't manage automations can't answer it.
    const other = await user("member", "aother");
    await owner.api.post(`/projects/${key}/members`, { user_id: other.id, role: "member" });
    expect((await other.api.post(`/automations/approvals/${ap.id}`, { decision: "approved" })).status).toBe(403);
    const ans = await dev.api.post(`/automations/approvals/${ap.id}`, { decision: "rejected", note: "Not this week" });
    expect(ans.status, JSON.stringify(ans.body)).toBe(200);
    expect(ans.body.run_status).toBe("done");
    const com = await until(async () => (await admin.from("comments").select("body_text").eq("work_item_id", t.id)).data?.[0]);
    expect(com.body_text).toBe("Rejected: Not this week");
    expect((await admin.from("work_items").select("status_id").eq("id", t.id).single()).data?.status_id).toBe(st.todo);
    await off(f);
  });

  it("tells admins once when a flow runs more than 100 times in an hour, and keeps running", async () => {
    const { flow: f } = await flow("Busy flow", { nodes: [trig({ kind: "item.created" }), act("a", { kind: "set_priority", priority: "medium" })], edges: [edge("trigger_1", "a")] });
    // 101 runs in the last hour, as if it had been busy.
    const fake = Array.from({ length: 101 }, () => ({ rule_id: f.id, project_id: projectId, status: "done", source: "event", graph: {} }));
    const ins = await admin.from("automation_runs").insert(fake as any);
    expect(ins.error).toBeNull();
    const t1 = await newTicket("Busy one");
    await until(async () => (await admin.from("work_items").select("priority").eq("id", t1.id).single()).data?.priority === "medium");
    const notices = async () => (await admin.from("notifications").select("id,title").eq("user_id", owner.id).eq("kind", "automation_busy").eq("entity_id", f.id)).data ?? [];
    const first = await until(async () => (await notices()).length ? await notices() : null);
    expect(first[0].title).toMatch(/more than 100 times/);
    // Still runs, and says so only once an hour.
    const t2 = await newTicket("Busy two");
    await until(async () => (await admin.from("work_items").select("priority").eq("id", t2.id).single()).data?.priority === "medium");
    expect(await notices()).toHaveLength(1);
    await off(f);
  });

  it("clears run logs older than the workspace's setting, and keeps waiting runs", async () => {
    const { flow: f } = await flow("Old logs", { nodes: [trig({ kind: "manual" }), act("a", { kind: "comment", text: "hi" })], edges: [edge("trigger_1", "a")] });
    const ws = await admin.from("workspace_settings").select("automation_log_days").eq("id", 1).single();
    const old = new Date(Date.now() - 10 * 86400_000).toISOString();
    const rows = [
      { rule_id: f.id, project_id: projectId, status: "done", source: "event", graph: {}, created_at: old, wait_kind: null, wait_until: null, next_attempt_at: old },
      { rule_id: f.id, project_id: projectId, status: "waiting", source: "event", graph: {}, created_at: old, wait_kind: "time", wait_until: new Date(Date.now() + 20 * 86400_000).toISOString(), next_attempt_at: new Date(Date.now() + 20 * 86400_000).toISOString() },
      { rule_id: f.id, project_id: projectId, status: "done", source: "event", graph: {}, created_at: new Date().toISOString(), wait_kind: null, wait_until: null, next_attempt_at: new Date().toISOString() },
    ];
    const ins = await admin.from("automation_runs").insert(rows as any).select("id,status,created_at");
    expect(ins.error).toBeNull();
    try {
      await admin.from("workspace_settings").update({ automation_log_days: 7 }).eq("id", 1);
      expect((await admin.rpc("automation_cleanup")).error).toBeNull();
      const left = (await admin.from("automation_runs").select("id,status").eq("rule_id", f.id)).data ?? [];
      expect(left).toHaveLength(2);
      expect(left.map((r) => r.status).sort()).toEqual(["done", "waiting"]);
    } finally {
      await off(f);
      await admin.from("workspace_settings").update({ automation_log_days: ws.data?.automation_log_days ?? 30 }).eq("id", 1);
    }
  });

  it("sends the personal due date reminder only to people who turned it on, once per ticket", async () => {
    // A time zone where it's daytime now, so the reminder is due to go out.
    const zones = ["UTC", "Asia/Kolkata", "Asia/Tokyo", "America/New_York", "Pacific/Auckland", "Europe/Berlin"];
    const hourIn = (z: string) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: z, hour: "numeric", hourCycle: "h23" }).format(new Date()));
    const tz = zones.find((z) => hourIn(z) >= 9 && hourIn(z) <= 21)!;
    const dayIn = (z: string, add: number) => {
      const d = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: z }).format(new Date())}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + add);
      return d.toISOString().slice(0, 10);
    };
    await admin.from("profiles").update({ time_zone: tz }).in("user_id", [owner.id, dev.id]);
    const mine = await newTicket("Due for owner", { assignee_id: owner.id, due_date: dayIn(tz, 2) });
    const theirs = await newTicket("Due for dev", { assignee_id: dev.id, due_date: dayIn(tz, 1) });
    // The owner turns it on for two days ahead; the developer never touches it (off).
    expect((await owner.api.patch("/notifications/prefs", { due_reminder: { on: true, days: 2 } })).status).toBe(200);
    const reminded = async (userId: string, itemId: string) => (await admin.from("notifications").select("id").eq("user_id", userId).eq("kind", "due_soon").eq("entity_id", itemId)).data ?? [];
    expect((await admin.rpc("due_reminders_run", { p_limit: 500 })).error).toBeNull();
    expect(await reminded(owner.id, mine.id)).toHaveLength(1);
    expect(await reminded(dev.id, theirs.id)).toHaveLength(0);
    // Running it again sends nothing new.
    await admin.rpc("due_reminders_run", { p_limit: 500 });
    expect(await reminded(owner.id, mine.id)).toHaveLength(1);
    await owner.api.patch("/notifications/prefs", { due_reminder: { on: false } });
  });

  it("lists each template with what starts it and its steps, for the gallery", async () => {
    const g = await owner.api.get("/automations/templates");
    const urgent = g.body.built_in.find((t: any) => t.key === "urgent_bug");
    expect(urgent.trigger).toBe("item.created");
    expect(urgent.chain[0]).toBe("trigger");
    expect(urgent.chain.length).toBeGreaterThan(1);
    for (const t of g.body.built_in) expect(t.chain[0], t.key).toBe("trigger");
    // A developer without Manage automations can look, but not copy one in.
    expect((await dev.api.get("/automations/templates")).status).toBe(200);
    expect((await dev.api.post(`/projects/${key}/automations/from-template`, { template: "due_reminder" })).status).toBe(403);
  });

  it("builds a template for an open flow without saving a new flow", async () => {
    const before = (await owner.api.get(`/projects/${key}/automations`)).body.flows.length;
    const r = await owner.api.post(`/projects/${key}/automations/template-graph`, { template: "urgent_bug" });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.name).toBeTruthy();
    expect(r.body.graph.nodes[0].type).toBe("trigger");
    expect(r.body.graph.nodes.length).toBeGreaterThan(1);
    expect((await owner.api.get(`/projects/${key}/automations`)).body.flows.length).toBe(before);
    expect((await owner.api.post(`/projects/${key}/automations/template-graph`, { template: "no_such_template" })).status).toBe(404);
    expect((await dev.api.post(`/projects/${key}/automations/template-graph`, { template: "urgent_bug" })).status).toBe(403);
  });
});


/** WQL grouping (1.0.0): counts for chart widgets and AI tools, with the person's own access. */
describe("WQL grouping", () => {
  it("groups the tickets a query finds by status and by week, and refuses bad input", async () => {
    const owner = await user("owner", "wqlg");
    const key = uniqueKey("WG");
    expect((await owner.api.post("/projects", { key, name: `Group ${key}`, visibility: "private", method: "kanban" })).status).toBe(201);
    const meta = await owner.api.get(`/projects/${key}/items/meta`);
    const todo = meta.body.statuses.find((s: any) => s.name === "To do")?.id ?? meta.body.statuses[0].id;
    const type = meta.body.types[0].id;
    for (const t of ["a", "b", "c"]) expect((await owner.api.post(`/projects/${key}/items`, { title: t, type_id: type, status_id: todo, story_points: 2 })).status).toBe(201);

    const q = encodeURIComponent(`project = ${key}`);
    const r = await owner.api.get(`/wql/group?q=${q}&by=status`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.matched).toBe(3);
    expect(r.body.rows[0]).toMatchObject({ label: "To do", value: 3, tickets: 3 });

    const split = await owner.api.get(`/wql/group?q=${q}&by=status&split=priority`);
    expect(split.body.split).toBe("priority");
    expect(split.body.rows[0].parts.reduce((n: number, p: any) => n + p.value, 0)).toBe(3);
    expect(split.body.series.length).toBeGreaterThan(0);

    const pts = await owner.api.get(`/wql/group?q=${q}&by=created_week&measure=points`);
    expect(pts.body.total).toBe(6);
    expect(pts.body.rows).toHaveLength(1);

    expect((await owner.api.get(`/wql/group?q=${encodeURIComponent("status = ")}&by=status`)).status).toBe(400);
    expect((await owner.api.get(`/wql/group?q=${q}&by=colour`)).status).toBe(400);
    expect((await owner.api.get(`/wql/group?q=${encodeURIComponent("kind = doc")}&by=status`)).status).toBe(400);
  });
});

import { beforeAll, describe, expect, it } from "vitest";
import { admin, type TestUser } from "../helpers/users";
import { addItem, makeProject, user, utcDate, type Fixture } from "./integrations-fixtures";

let owner: TestUser, member: TestUser, member2: TestUser, guest: TestUser;
let P: Fixture, Q: Fixture;
const project = (f: Fixture) => ({ field: "project", op: "is", values: [f.id] });
const query = (u: TestUser, kind: string, where: unknown[] = [], range: unknown = { preset: "90d" }) =>
  u.api.post("/analytics/query", { kind, filter: { range, where } });

beforeAll(async () => {
  owner = await user("owner");
  member = await user("member");
  member2 = await user("member", "member2");
  guest = await user("guest");
  P = await makeProject(owner.id, [{ user_id: member.id, role: "member" }, { user_id: member2.id, role: "member" }], "AN");
  Q = await makeProject(owner.id, [], "AQ");
  const label = await admin.from("labels").insert({ project_id: P.id, name: "Billing", color: "#16a34a" }).select("id").single();
  const a = await addItem(P, member.id, { assignee_id: member.id, priority: "high" });
  await admin.from("work_item_labels").insert({ work_item_id: a.id, label_id: label.data!.id });
  await addItem(P, member.id, { assignee_id: member.id, status_id: P.statuses.done, completed_at: new Date().toISOString() });
  await addItem(P, member.id, { assignee_id: member2.id, due_date: utcDate(-3) });
  await addItem(P, member.id, {});
  await addItem(Q, owner.id, { assignee_id: owner.id });
});

describe("analytics query (WL-18)", () => {
  it("filters by any field, with names matched across projects in any case", async () => {
    const all = await query(owner, "kpis", [project(P)]);
    expect(all.status).toBe(200);
    expect(all.body.data.totals).toMatchObject({ open: 3, done: 1, created: 4, overdue: 1 });
    const status = await query(owner, "kpis", [project(P), { field: "status", op: "is", values: ["DONE"] }]);
    expect(status.body.data.totals).toMatchObject({ open: 0, done: 1 });
    const notDone = await query(owner, "kpis", [project(P), { field: "status_category", op: "is_not", values: ["done"] }]);
    expect(notDone.body.data.totals.open).toBe(3);
    const label = await query(owner, "kpis", [project(P), { field: "label", op: "is", values: ["billing"] }]);
    expect(label.body.data.totals.open).toBe(1);
    const prio = await query(owner, "kpis", [project(P), { field: "priority", op: "is", values: ["high", "urgent"] }]);
    expect(prio.body.data.totals.open).toBe(1);
    const unassigned = await query(owner, "kpis", [project(P), { field: "assignee", op: "is", values: ["none"] }]);
    expect(unassigned.body.data.totals.open).toBe(1);
    const assigned = await query(owner, "kpis", [project(P), { field: "assignee", op: "not_empty" }]);
    expect(assigned.body.data.totals.open).toBe(2);
    const both = await query(owner, "kpis", [project(P), { field: "assignee", op: "is", values: [member.id] }, { field: "priority", op: "is_not", values: ["high"] }]);
    expect(both.body.data.totals).toMatchObject({ open: 0, done: 1 });
  });

  it("answers every widget kind, and refuses unknown ones and bad filters", async () => {
    for (const kind of ["kpis", "throughput", "overdue", "workload", "health"]) {
      expect((await query(owner, kind, [project(P)])).status).toBe(200);
    }
    const t = await query(owner, "throughput", [project(P)], { preset: "custom", from: utcDate(-27), to: utcDate(0) });
    expect(t.body.data.weeks.length).toBeGreaterThanOrEqual(4);
    expect((await query(owner, "overdue", [project(P)])).body.data.items[0]).toMatchObject({ assignee_id: member2.id });
    expect((await query(owner, "health", [project(P)])).body.data.map((h: { project: { id: string } }) => h.project.id)).toEqual([P.id]);
    expect((await owner.api.post("/analytics/query", { kind: "nope" })).status).toBe(400);
    expect((await query(owner, "kpis", [{ field: "status", op: "is", values: [] }])).status).toBe(400);
    expect((await query(owner, "kpis", [], { preset: "custom", from: "2026-05-01", to: "2026-04-01" })).status).toBe(400);
  });

  it("only counts projects the viewer can open, and follows people permissions", async () => {
    // The member isn't in Q: filtering on it gives nothing.
    expect((await query(member, "kpis", [project(Q)])).body.data.totals.open).toBe(0);
    // Their own numbers are fine; someone else's are refused; workload lists only them.
    expect((await query(member, "kpis", [project(P), { field: "assignee", op: "is", values: ["me"] }])).body.data.totals).toMatchObject({ open: 1, done: 1 });
    expect((await query(member, "kpis", [{ field: "assignee", op: "is", values: [member2.id] }])).status).toBe(403);
    expect((await query(member, "workload", [project(P)])).body.data.people.map((p: { user_id: string }) => p.user_id)).toEqual([member.id]);
    // A team with someone they can't see is refused too.
    const team = await owner.api.post("/teams", { name: `Analytics ${Date.now()}`, user_ids: [member.id, member2.id] });
    expect((await query(member, "kpis", [{ field: "team", op: "is", values: [team.body.team.id] }])).status).toBe(403);
    expect((await query(owner, "kpis", [project(P), { field: "team", op: "is", values: [team.body.team.id] }])).body.data.totals.open).toBe(2);
    await owner.api.del(`/teams/${team.body.team.id}`);
    // Guests have no dashboard.
    expect((await query(guest, "kpis")).status).toBe(403);
  });

  it("offers filter choices limited to what the viewer can see", async () => {
    const o = await member.api.get("/analytics/options");
    expect(o.status).toBe(200);
    expect(o.body.projects.map((p: { id: string }) => p.id)).toContain(P.id);
    expect(o.body.projects.map((p: { id: string }) => p.id)).not.toContain(Q.id);
    expect(o.body.people.map((p: { user_id: string }) => p.user_id)).toEqual([member.id]);
    expect(o.body.labels.map((l: { name: string }) => l.name)).toContain("Billing");
    expect((await guest.api.get("/analytics/options")).status).toBe(403);
  });
});

describe("saved filters", () => {
  it("are private to their owner and can be renamed and deleted", async () => {
    const filter = { range: { preset: "30d" }, where: [{ field: "priority", op: "is", values: ["high"] }] };
    const made = await member.api.post("/analytics/filters", { name: "High priority", filter });
    expect(made.status).toBe(201);
    expect(made.body.filter).toMatchObject({ name: "High priority", filter });
    expect((await member.api.get("/analytics/filters")).body.filters.map((f: { id: string }) => f.id)).toContain(made.body.filter.id);
    expect((await member2.api.get("/analytics/filters")).body.filters.map((f: { id: string }) => f.id)).not.toContain(made.body.filter.id);
    expect((await member2.api.del(`/analytics/filters/${made.body.filter.id}`)).status).toBe(404);
    const renamed = await member.api.patch(`/analytics/filters/${made.body.filter.id}`, { version: made.body.filter.version, name: "Urgent work" });
    expect(renamed.status).toBe(200);
    expect(renamed.body.filter.name).toBe("Urgent work");
    expect((await member.api.post("/analytics/filters", { name: "Bad", filter: { where: [{ field: "nope" }] } })).status).toBe(400);
    expect((await member.api.del(`/analytics/filters/${made.body.filter.id}`)).status).toBe(200);
    expect((await guest.api.post("/analytics/filters", { name: "x", filter })).status).toBe(403);
  });
});

describe("flow widgets (WL-21)", () => {
  const flow = (u: TestUser, kind: string, where: unknown[] = [], extra: Record<string, unknown> = {}) =>
    u.api.post("/analytics/query", { kind, filter: { range: { preset: "90d" }, where }, ...extra });

  it("records status moves and works out cycle time, ageing and flow", async () => {
    const F = await makeProject(owner.id, [], "FL");
    const a = await addItem(F, owner.id, { assignee_id: owner.id });
    const b = await addItem(F, owner.id, {});
    await admin.from("work_items").update({ status_id: F.statuses.progress }).eq("id", a.id);
    await admin.from("work_items").update({ status_id: F.statuses.done, completed_at: new Date().toISOString() }).eq("id", a.id);
    await admin.from("work_items").update({ status_id: F.statuses.progress }).eq("id", b.id);
    // Assignee changes are kept too (WL-14); here we check the status moves.
    const events = await admin.from("work_item_events").select("kind,to_category").eq("work_item_id", a.id).eq("kind", "status").order("at");
    expect(events.data!.map((e) => e.to_category)).toEqual(["todo", "in_progress", "done"]);

    const where = [{ field: "project", op: "is", values: [F.id] }];
    const ct = await flow(owner, "cycle_time", where);
    expect(ct.status).toBe(200);
    expect(ct.body.data).toMatchObject({ count: 1, not_started: 0 });
    expect(ct.body.data.slowest[0].key).toBe(`${F.key}-${a.number}`);

    const ag = await flow(owner, "ageing", where);
    expect(ag.body.data.total).toBe(1);
    expect(ag.body.data.items[0].key).toBe(`${F.key}-${b.number}`);

    const cfd = await flow(owner, "cfd", where);
    expect(cfd.body.data.grain).toBe("day");
    expect(cfd.body.data.points.at(-1)).toMatchObject({ todo: 0, in_progress: 1, done: 1 });
  });

  it("reports sprints: committed, added, done and carried over", async () => {
    const S = await makeProject(owner.id, [], "SR");
    const sprint = await admin.from("sprints").insert({ project_id: S.id, name: "SR 1", state: "planned" } as never).select("id").single();
    const sid = sprint.data!.id as string;
    const x = await addItem(S, owner.id, { sprint_id: sid, story_points: 3 });
    const y = await addItem(S, owner.id, { sprint_id: sid, story_points: 5 });
    // Started an hour ago; then one more ticket joins, one is finished.
    const started = new Date(Date.now() - 3600_000).toISOString();
    await admin.from("work_item_events").update({ at: new Date(Date.now() - 7200_000).toISOString() }).in("work_item_id", [x.id, y.id]);
    await admin.from("sprints").update({ state: "active", started_at: started } as never).eq("id", sid);
    const z = await addItem(S, owner.id, {});
    await admin.from("work_items").update({ sprint_id: sid }).eq("id", z.id);
    await admin.from("work_items").update({ status_id: S.statuses.done, completed_at: new Date().toISOString() }).eq("id", x.id);

    const r = await flow(owner, "sprints", [{ field: "sprint", op: "is", values: [sid] }]);
    expect(r.status).toBe(200);
    expect(r.body.data.sprints).toHaveLength(1);
    expect(r.body.data.sprints[0]).toMatchObject({ committed: 2, committed_points: 8, added: 1, removed: 0, done: 1, done_points: 3, carried_over: 2 });
  });

  it("breaks down by any field, hiding people the viewer can't see", async () => {
    const where = [{ field: "project", op: "is", values: [P.id] }];
    const byPrio = await flow(owner, "breakdown", where, { group: "priority" });
    expect(byPrio.status).toBe(200);
    expect(byPrio.body.data.rows.find((r: { key: string }) => r.key === "high")).toMatchObject({ open: 1 });
    expect((await flow(owner, "breakdown", where)).status).toBe(400);
    expect((await flow(owner, "breakdown", where, { group: "nope" })).status).toBe(400);

    // A member without people analytics sees others grouped as "Other people".
    const byPerson = await flow(member, "breakdown", where, { group: "assignee" });
    expect(byPerson.status).toBe(200);
    const keys = byPerson.body.data.rows.map((r: { key: string }) => r.key);
    expect(keys).not.toContain(member2.id);
    expect(keys).toContain("others");
    expect((await flow(guest, "cycle_time")).status).toBe(403);
  });
});

describe("person view for 1:1s (WL-14)", () => {
  const report = (u: TestUser, userId: string, where: unknown[], group = "month") =>
    u.api.post("/analytics/person", { user_id: userId, group, filter: { range: { preset: "30d" }, where } });

  it("counts finished, reviewed, comments, carried over, reopens and waiting, with people rules", async () => {
    const R = await makeProject(owner.id, [{ user_id: member.id, role: "member" }, { user_id: member2.id, role: "member" }], "PV");
    const move = (id: string, status: string) => admin.from("work_items").update({ status_id: status }).eq("id", id);

    // t1: member's ticket goes through review; member2 moves it to done; then it's reopened and done again.
    const t1 = await addItem(R, member.id, { assignee_id: member.id, story_points: 3 });
    await move(t1.id, R.statuses.progress);
    await move(t1.id, R.statuses.review);
    await move(t1.id, R.statuses.done);
    await admin.from("work_item_events").update({ actor_id: member2.id }).eq("work_item_id", t1.id).eq("kind", "status").eq("to_id", R.statuses.done);
    await move(t1.id, R.statuses.progress);
    await move(t1.id, R.statuses.done);

    // t2: open in a sprint when it closed.
    const sprint = await admin.from("sprints").insert({ project_id: R.id, name: "PV 1", state: "planned" } as never).select("id").single();
    const sid = sprint.data!.id as string;
    const t2 = await addItem(R, member.id, { assignee_id: member.id, sprint_id: sid });
    await admin.from("work_item_events").update({ at: new Date(Date.now() - 3 * 3600_000).toISOString() }).eq("work_item_id", t2.id);
    await admin.from("sprints").update({ state: "closed", started_at: new Date(Date.now() - 2 * 3600_000).toISOString(), completed_at: new Date().toISOString() } as never).eq("id", sid);

    // A comment, and a ticket of member2's that blocks one of member's.
    await admin.from("comments").insert({ work_item_id: t1.id, author_id: member.id, body: { type: "doc", content: [] }, body_text: "Looks good" } as never);
    const blocker = await addItem(R, member2.id, { assignee_id: member2.id });
    const blocked = await addItem(R, member.id, { assignee_id: member.id });
    await admin.from("work_item_links").insert({ from_id: blocker.id, to_id: blocked.id, kind: "blocks", created_at: new Date(Date.now() - 86400_000).toISOString() } as never);

    const where = [{ field: "project", op: "is", values: [R.id] }];
    const r = await report(owner, member.id, where);
    expect(r.status).toBe(200);
    expect(r.body.report.person.user_id).toBe(member.id);
    expect(r.body.report.summary).toMatchObject({
      finished: 1, finished_points: 3, comments: 1, commented_tickets: 1, carried_over: 1,
      reopened_tickets: 1, reopen_count: 1, review_wait_tickets: 1, blocked_tickets: 1,
    });
    expect(r.body.report.summary.blocked_days).toBeGreaterThanOrEqual(0.9);
    expect(r.body.report.reopened_items[0]).toMatchObject({ key: `${R.key}-${t1.number}`, count: 1 });
    expect(r.body.report.carried_items[0]).toMatchObject({ key: `${R.key}-${t2.number}`, sprint: "PV 1" });

    // member2 reviewed member's ticket (and didn't finish it themselves).
    const r2 = await report(owner, member2.id, where);
    expect(r2.body.report.summary).toMatchObject({ reviewed: 1, finished: 0 });

    // By year and by sprint.
    const year = await report(owner, member.id, where, "year");
    expect(year.body.report.periods.at(-1)).toMatchObject({ completed: 1, reopen_count: 1, carried_over: 1 });
    const bySprint = await report(owner, member.id, where, "sprint");
    expect(bySprint.body.report.periods.find((p: { key: string }) => p.key === sid)).toMatchObject({ label: "PV 1", carried_over: 1 });

    // Everyone may see their own; a member can't see someone else's. Bad input is refused.
    expect((await report(member, member.id, where)).status).toBe(200);
    expect((await report(member, member2.id, where)).status).toBe(403);
    expect((await report(owner, member.id, where, "week")).status).toBe(400);
  });
});

describe("analytics export (WL-23)", () => {
  const exp = (u: TestUser, kind: string, extra: Record<string, unknown> = {}) =>
    u.api.post("/analytics/export", { kind, filter: { range: { preset: "90d" }, where: [project(P)] }, ...extra });

  it("downloads a widget as CSV for people with Export analytics, with the same filters", async () => {
    const res = await exp(owner, "overdue", { title: "Overdue: Q4" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(res.headers.get("content-disposition")).toMatch(/attachment; filename=".*Overdue Q4 \d{4}-\d{2}-\d{2} to \d{4}-\d{2}-\d{2}\.csv"/);
    const lines = String(res.body).replace(/^\uFEFF/, "").trim().split("\r\n");
    expect(lines[0]).toBe("Key,Title,Status,Priority,Assignee,Due date,Days overdue");
    expect(lines).toHaveLength(2); // one overdue ticket in P
    const kpis = String((await exp(owner, "kpis")).body);
    expect(kpis).toContain("Open now,3");
    for (const kind of ["throughput", "workload", "health", "cycle_time", "ageing", "cfd", "sprints"]) {
      expect((await exp(owner, kind)).status, kind).toBe(200);
    }
    expect(String((await exp(owner, "breakdown", { group: "priority" })).body)).toMatch(/^\uFEFF?Priority,Open,In progress,Done/);
  });

  it("needs Export analytics: the built-in Member role doesn't have it, a custom role can", async () => {
    const exporter = await user("member", "exporter");
    await admin.from("project_members").insert({ project_id: P.id, user_id: exporter.id, role: "member" });
    expect((await exp(exporter, "kpis")).status).toBe(403);
    expect((await exp(guest, "kpis")).status).toBe(403);
    const made = await owner.api.post("/roles", {
      scope: "workspace", name: `Exporter ${Date.now()}`, base: "member", permissions: ["dashboard.view", "analytics.export"],
    });
    expect(made.status).toBe(201);
    const v = (await admin.from("profiles").select("version").eq("user_id", exporter.id).single()).data!.version;
    expect((await owner.api.patch(`/admin/people/${exporter.id}`, { version: v, role_id: made.body.role.id })).status).toBe(200);
    const ok = await exp(exporter, "kpis");
    expect(ok.status).toBe(200);
    // Project access still applies: Q isn't theirs, so a filter on it counts nothing.
    const q = await exporter.api.post("/analytics/export", { kind: "kpis", filter: { range: { preset: "90d" }, where: [project(Q)] } });
    expect(String(q.body)).toContain("Open now,0");
  });
});

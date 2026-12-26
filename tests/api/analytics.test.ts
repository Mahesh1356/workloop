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

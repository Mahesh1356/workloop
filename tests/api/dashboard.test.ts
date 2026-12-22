import { beforeAll, describe, expect, it, afterAll } from "vitest";
import { admin, makeApi, type TestUser } from "../helpers/users";
import { addItem, makeProject, user, utcDate, type Fixture } from "./integrations-fixtures";

let owner: TestUser, adminU: TestUser, member: TestUser, member2: TestUser, guest: TestUser;
let P1: Fixture, P2: Fixture;
const cpu: Record<string, string> = {};
const timing = (h: Headers) => h.get("server-timing") ?? "";

beforeAll(async () => {
  owner = await user("owner");
  adminU = await user("admin");
  member = await user("member");
  member2 = await user("member", "member2");
  guest = await user("guest");

  // P1: no milestone. member: 3 open (1 overdue, 1 in review), 2 done. member2: 1 open overdue. Unassigned: 1 open.
  P1 = await makeProject(owner.id, [
    { user_id: member.id, role: "member" },
    { user_id: member2.id, role: "member" },
    { user_id: guest.id, role: "viewer" },
  ], "D");
  await addItem(P1, member.id, { assignee_id: member.id, due_date: utcDate(-1) });
  await addItem(P1, member.id, { assignee_id: member.id, status_id: P1.statuses.review, story_points: 3 });
  await addItem(P1, member.id, { assignee_id: member.id, status_id: P1.statuses.progress, due_date: utcDate(5), story_points: 2 });
  await addItem(P1, member.id, { assignee_id: member.id, status_id: P1.statuses.done });
  await addItem(P1, member.id, { assignee_id: member.id, status_id: P1.statuses.done });
  await addItem(P1, member.id, { assignee_id: member2.id, due_date: utcDate(-10) });
  await addItem(P1, member.id, {});
  // epics never count
  await addItem(P1, member.id, { type_id: P1.types.epic, assignee_id: member.id, due_date: utcDate(-3) });

  // P2: a milestone 60 days out with 2 open tickets; 2 done in the last 4 weeks -> pace 0.5/week -> 28 days -> on track
  P2 = await makeProject(owner.id, [], "E");
  const ms = await admin.from("milestones").insert({ project_id: P2.id, name: "GA", target_date: utcDate(60) }).select("id").single();
  await addItem(P2, owner.id, { milestone_id: ms.data!.id });
  await addItem(P2, owner.id, { milestone_id: ms.data!.id });
  await addItem(P2, owner.id, { status_id: P2.statuses.done, milestone_id: ms.data!.id });
  await addItem(P2, owner.id, { status_id: P2.statuses.done });
});

afterAll(() => {
  console.log("[dashboard] Server-Timing:", JSON.stringify(cpu, null, 1));
});

describe("access", () => {
  it("admin-only widgets are 403 for members and guests, 401 signed out", async () => {
    for (const w of ["workload", "throughput", "overdue"]) {
      expect((await member.api.get(`/dashboard/${w}`)).status).toBe(403);
      expect((await guest.api.get(`/dashboard/${w}`)).status).toBe(403);
      expect((await makeApi().get(`/dashboard/${w}`)).status).toBe(401);
      expect((await adminU.api.get(`/dashboard/${w}?project=${P1.id}`)).status).toBe(200);
    }
    expect((await guest.api.get("/dashboard/health")).status).toBe(403);
    expect((await guest.api.get("/dashboard/me")).status).toBe(403);
  });

  it("validates filters", async () => {
    expect((await owner.api.get(`/dashboard/workload?from=2026-02-01&to=2026-01-01`)).status).toBe(400);
    expect((await owner.api.get(`/dashboard/workload?project=nope`)).status).toBe(400);
  });
});

describe("numbers on a seeded project", () => {
  it("workload per person (ordered by name, not ranked)", async () => {
    const r = await owner.api.get(`/dashboard/workload?project=${P1.id}`);
    cpu["GET workload"] = timing(r.headers);
    expect(r.status).toBe(200);
    const people = r.body.people as { user_id: string; display_name: string }[];
    expect(people.map((p) => p.user_id).sort()).toEqual([member.id, member2.id].sort());
    expect(people.map((p) => p.display_name)).toEqual([...people.map((p) => p.display_name)].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())));
    const m = people.find((p) => p.user_id === member.id);
    expect(m).toMatchObject({ open: 3, overdue: 1, in_progress: 1, in_review: 1, done: 2, done_prev: 0, open_points: 5 });
    expect(Number((m as Record<string, unknown>).avg_days_in_review)).toBeGreaterThanOrEqual(0);
    expect(people.find((p) => p.user_id === member2.id)).toMatchObject({ open: 1, overdue: 1, in_progress: 0, in_review: 0, done: 0 });
    // person filter
    const one = await owner.api.get(`/dashboard/workload?project=${P1.id}&person=${member2.id}`);
    expect(one.body.people).toHaveLength(1);
  });

  it("throughput per week and totals", async () => {
    const r = await owner.api.get(`/dashboard/throughput?project=${P1.id}&from=${utcDate(-27)}&to=${utcDate(0)}`);
    cpu["GET throughput"] = timing(r.headers);
    expect(r.status).toBe(200);
    expect(r.body.totals).toMatchObject({ done: 2, created: 7, open: 5, overdue: 2, done_prev: 0 });
    expect(r.body.weeks.length).toBeGreaterThanOrEqual(4);
    const sum = (k: "done" | "created") => r.body.weeks.reduce((a: number, w: Record<string, number>) => a + w[k]!, 0);
    expect(sum("done")).toBe(2);
    expect(sum("created")).toBe(7);
  });

  it("overdue list, oldest first", async () => {
    const r = await owner.api.get(`/dashboard/overdue?project=${P1.id}`);
    cpu["GET overdue"] = timing(r.headers);
    expect(r.body.total).toBe(2);
    expect(r.body.items.map((i: { days_overdue: number }) => i.days_overdue)).toEqual([10, 1]);
    expect(r.body.items[0]).toMatchObject({ project_key: P1.key, assignee_id: member2.id });
  });

  it("project health: overdue share without a milestone, projection with one", async () => {
    const r = await owner.api.get(`/dashboard/health?project=${P1.id}`);
    cpu["GET health"] = timing(r.headers);
    expect(r.status).toBe(200);
    expect(r.body.projects).toHaveLength(1);
    // 2 of 5 open tickets overdue = 40% -> slipping
    expect(r.body.projects[0]).toMatchObject({ health: "slipping", basis: "overdue", open: 5, overdue: 2 });
    expect(r.body.projects[0].reason).toContain("2 of 5");

    const r2 = await owner.api.get(`/dashboard/health?project=${P2.id}`);
    expect(r2.body.projects[0]).toMatchObject({ health: "on_track", basis: "milestone", pace: 0.5, projected: utcDate(28) });
    expect(r2.body.projects[0].milestone).toMatchObject({ name: "GA", remaining: 2, total: 3, target_date: utcDate(60) });

    // move the target closer: 28 days needed, 25 days left -> at risk; 10 days left -> slipping
    await admin.from("milestones").update({ target_date: utcDate(25) }).eq("project_id", P2.id);
    expect((await owner.api.get(`/dashboard/health?project=${P2.id}`)).body.projects[0].health).toBe("at_risk");
    await admin.from("milestones").update({ target_date: utcDate(10) }).eq("project_id", P2.id);
    expect((await owner.api.get(`/dashboard/health?project=${P2.id}`)).body.projects[0].health).toBe("slipping");
  });

  it("members see health only for projects they can view", async () => {
    expect((await member.api.get(`/dashboard/health?project=${P1.id}`)).body.projects).toHaveLength(1);
    expect((await member.api.get(`/dashboard/health?project=${P2.id}`)).body.projects).toEqual([]);
  });

  it("personal view shows only the caller's own numbers", async () => {
    const r = await member.api.get(`/dashboard/me`);
    cpu["GET me"] = timing(r.headers);
    expect(r.status).toBe(200);
    expect(r.body.workload.user_id).toBe(member.id);
    expect(r.body.workload.open).toBeGreaterThanOrEqual(3);
    expect(r.body.overdue.items.every((i: { assignee_id: string }) => i.assignee_id === member.id)).toBe(true);
    expect(r.body.throughput.totals.done).toBeGreaterThanOrEqual(2);
  });
});

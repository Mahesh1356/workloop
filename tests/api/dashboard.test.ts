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
  it("guests get 403 and signed-out visitors 401; members without people analytics see only their own numbers", async () => {
    for (const w of ["workload", "throughput", "overdue"]) {
      expect((await member.api.get(`/dashboard/${w}?project=${P1.id}`)).status).toBe(200);
      expect((await member.api.get(`/dashboard/${w}?person=${member2.id}`)).status).toBe(403);
      expect((await guest.api.get(`/dashboard/${w}`)).status).toBe(403);
      expect((await makeApi().get(`/dashboard/${w}`)).status).toBe(401);
      expect((await adminU.api.get(`/dashboard/${w}?project=${P1.id}`)).status).toBe(200);
    }
    expect((await guest.api.get("/dashboard/health")).status).toBe(403);
    expect((await guest.api.get("/dashboard/me")).status).toBe(403);
    const mine = await member.api.get(`/dashboard/workload?project=${P1.id}`);
    expect(mine.body.people.map((p: { user_id: string }) => p.user_id)).toEqual([member.id]);
    expect((await member.api.get("/dashboard/people")).body).toMatchObject({ scope: "me", people: [{ user_id: member.id }] });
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

describe("WL-17: who sees whose numbers", () => {
  const ids = (r: { body: { people: { user_id: string }[] } }) => r.body.people.map((p) => p.user_id).sort();
  const version = async (id: string) => (await admin.from("profiles").select("version").eq("user_id", id).single()).data!.version;

  it("a team lead with \"teams they lead\" sees their team, and loses it when no longer lead", async () => {
    const made = await owner.api.post("/roles", {
      scope: "workspace", name: `Team lead ${Date.now()}`, base: "member",
      permissions: ["dashboard.view", "analytics.people_teams"],
    });
    expect(made.status).toBe(201);
    expect((await owner.api.patch(`/admin/people/${member.id}`, { version: await version(member.id), role_id: made.body.role.id })).status).toBe(200);
    const team = await owner.api.post("/teams", { name: `WL-17 ${Date.now()}`, user_ids: [member.id, member2.id] });
    expect(team.status).toBe(201);
    const t = team.body.team.id as string;

    // Only admins choose leads.
    expect((await member.api.patch(`/teams/${t}/members/${member.id}`, { is_lead: true })).status).toBe(403);
    expect((await owner.api.patch(`/teams/${t}/members/${guest.id}`, { is_lead: true })).status).toBe(404);
    // In the team but not its lead: still only their own numbers.
    expect((await member.api.get(`/dashboard/workload?person=${member2.id}`)).status).toBe(403);

    const lead = await owner.api.patch(`/teams/${t}/members/${member.id}`, { is_lead: true });
    expect(lead.status).toBe(200);
    expect(lead.body.member).toMatchObject({ user_id: member.id, is_lead: true });
    const listed = (await owner.api.get("/teams")).body.teams.find((x: { id: string }) => x.id === t);
    expect(listed.members[0]).toMatchObject({ user_id: member.id, is_lead: true });

    const people = await member.api.get("/dashboard/people");
    expect(people.body.scope).toBe("some");
    expect(people.body.people.map((p: { user_id: string }) => p.user_id).sort()).toEqual([member.id, member2.id].sort());
    expect(ids(await member.api.get(`/dashboard/workload?project=${P1.id}`))).toEqual([member.id, member2.id].sort());
    expect((await member.api.get(`/dashboard/workload?project=${P1.id}&person=${member2.id}`)).status).toBe(200);
    // Someone outside the team stays hidden.
    expect((await member.api.get(`/dashboard/workload?person=${adminU.id}`)).status).toBe(403);

    expect((await owner.api.patch(`/teams/${t}/members/${member.id}`, { is_lead: false })).status).toBe(200);
    expect((await member.api.get(`/dashboard/workload?person=${member2.id}`)).status).toBe(403);
    expect(ids(await member.api.get(`/dashboard/workload?project=${P1.id}`))).toEqual([member.id]);

    // "Everyone" sees everyone, team or not.
    expect((await owner.api.patch(`/roles/${made.body.role.id}`, {
      version: made.body.role.version, permissions: ["dashboard.view", "analytics.people_all"],
    })).status).toBe(200);
    expect((await member.api.get(`/dashboard/workload?person=${adminU.id}`)).status).toBe(200);
    expect((await member.api.get("/dashboard/people")).body.scope).toBe("everyone");

    // Put things back for the rest of the file.
    const memberRole = (await owner.api.get("/roles")).body.roles.find((r: { scope: string; key: string }) => r.scope === "workspace" && r.key === "member");
    expect((await owner.api.patch(`/admin/people/${member.id}`, { version: await version(member.id), role_id: memberRole.id })).status).toBe(200);
    await owner.api.del(`/teams/${t}`);
  });

  it("a project lead with \"projects they lead\" sees that project's people", async () => {
    const made = await owner.api.post("/roles", {
      scope: "workspace", name: `Project lead ${Date.now()}`, base: "member",
      permissions: ["dashboard.view", "analytics.people_projects"],
    });
    expect((await owner.api.patch(`/admin/people/${member2.id}`, { version: await version(member2.id), role_id: made.body.role.id })).status).toBe(200);
    expect((await member2.api.get(`/dashboard/workload?person=${member.id}`)).status).toBe(403);
    await admin.from("projects").update({ lead_id: member2.id }).eq("id", P1.id);
    expect((await member2.api.get(`/dashboard/workload?person=${member.id}`)).status).toBe(200);
    expect((await member2.api.get(`/dashboard/workload?person=${adminU.id}`)).status).toBe(403);
    await admin.from("projects").update({ lead_id: owner.id }).eq("id", P1.id);
    expect((await member2.api.get(`/dashboard/workload?person=${member.id}`)).status).toBe(403);
  });
});

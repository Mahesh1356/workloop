import { beforeAll, describe, expect, it, afterAll } from "vitest";
import { admin, makeApi, type TestUser } from "../helpers/users";
import { addItem, makeProject, user, utcDate, type Fixture } from "./integrations-fixtures";

let owner: TestUser, member: TestUser, client: TestUser, outsider: TestUser;
let P: Fixture;
const cpu: Record<string, string> = {};
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

beforeAll(async () => {
  owner = await user("owner");
  member = await user("member");
  client = await user("guest", "client");
  outsider = await user("guest", "outsider");
  P = await makeProject(owner.id, [
    { user_id: member.id, role: "member" },
    { user_id: client.id, role: "viewer" },
  ], "C");
  const ms = await admin.from("milestones").insert({ project_id: P.id, name: "Beta launch", target_date: utcDate(30), description: "INTERNAL milestone note" }).select("id").single();
  await addItem(P, member.id, { title: "Shipped login", status_id: P.statuses.done, assignee_id: member.id, milestone_id: ms.data!.id, description_text: "SECRET internal description" });
  await addItem(P, member.id, { title: "Building checkout", status_id: P.statuses.progress, assignee_id: member.id, milestone_id: ms.data!.id });
  await addItem(P, member.id, { title: "Plan reports", rank: "a0000" });
  await addItem(P, member.id, { title: "Big epic", type_id: P.types.epic });
  const it = await addItem(P, member.id, { title: "Commented ticket" });
  await admin.from("comments").insert({ work_item_id: it.id, author_id: member.id, body: { type: "doc" }, body_text: "PRIVATE comment text" });
});

afterAll(() => {
  console.log("[portal] Server-Timing:", JSON.stringify(cpu, null, 1));
});

describe("client portal", () => {
  it("is off by default (404 even for the owner)", async () => {
    expect((await owner.api.get(`/portal/${P.key}`)).status).toBe(404);
    expect((await client.api.get(`/portal/${P.key}`)).status).toBe(404);
  });

  it("only project admins can turn it on", async () => {
    expect((await member.api.put(`/portal/${P.key}/settings`, { enabled: true })).status).toBe(403);
    expect((await client.api.put(`/portal/${P.key}/settings`, { enabled: true })).status).toBe(403);
    expect((await makeApi().put(`/portal/${P.key}/settings`, { enabled: true })).status).toBe(401);
    const r = await owner.api.put(`/portal/${P.key}/settings`, { enabled: true });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ enabled: true, portal_path: `/portal/${P.key}` });
    expect((await owner.api.get(`/portal/${P.key}/settings`)).body.enabled).toBe(true);
  });

  it("returns only safe fields to a guest viewer", async () => {
    const r = await client.api.get(`/portal/${P.key.toLowerCase()}`);
    cpu["GET portal"] = r.headers.get("server-timing") ?? "";
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(["milestones", "next", "next_source", "progress", "project", "shipped", "sprint"]);
    expect(Object.keys(r.body.project).sort()).toEqual(["color", "icon", "key", "name"]);
    // epics don't count toward progress
    expect(r.body.progress).toMatchObject({ total: 4, done: 1, in_progress: 1 });
    expect(r.body.milestones).toEqual([
      { name: "Beta launch", target_date: utcDate(30), state: "open", total: 2, done: 1, overdue: false },
    ]);
    expect(r.body.shipped.map((s: { title: string }) => s.title)).toEqual(["Shipped login"]);
    expect(r.body.shipped[0]).toMatchObject({ type: "Task", completed_on: utcDate(0) });
    expect(r.body.next_source).toBe("backlog");
    expect(r.body.next[0]).toMatchObject({ title: "Building checkout", started: true });
    expect(r.body.next.map((n: { title: string }) => n.title)).not.toContain("Big epic");

    const text = JSON.stringify(r.body);
    expect(text).not.toMatch(UUID);
    expect(text).not.toContain("@");
    expect(text).not.toContain("SECRET");
    expect(text).not.toContain("INTERNAL");
    expect(text).not.toContain("PRIVATE");
    expect(text).not.toContain(member.email);
  });

  it("is 404 for people without access to the project", async () => {
    expect((await outsider.api.get(`/portal/${P.key}`)).status).toBe(404);
    expect((await makeApi().get(`/portal/${P.key}`)).status).toBe(401);
  });

  it("lists portal projects and flags portal-only guests", async () => {
    const c = await client.api.get("/portal");
    expect(c.status).toBe(200);
    expect(c.body.projects.map((p: { key: string }) => p.key)).toEqual([P.key]);
    expect(c.body.projects[0]).toMatchObject({ total: 4, done: 1 });
    expect(c.body.portal_only).toBe(true);
    expect((await member.api.get("/portal")).body.portal_only).toBe(false);
    const o = await outsider.api.get("/portal");
    expect(o.body).toEqual({ projects: [], portal_only: false });
  });

  it("shows the active sprint's work under Coming next", async () => {
    const sp = await admin.from("sprints").insert({ project_id: P.id, name: "Sprint 7", state: "active", end_at: `${utcDate(10)}T12:00:00Z` }).select("id").single();
    const item = await addItem(P, member.id, { title: "Sprint work", sprint_id: sp.data!.id });
    const r = await client.api.get(`/portal/${P.key}`);
    expect(r.body.next_source).toBe("sprint");
    expect(r.body.sprint).toEqual({ name: "Sprint 7", ends_on: utcDate(10) });
    expect(r.body.next.map((n: { title: string }) => n.title)).toEqual(["Sprint work"]);
    await admin.from("work_items").delete().eq("id", item.id);
    await admin.from("sprints").delete().eq("id", sp.data!.id);
  });

  it("turning it off hides it again", async () => {
    await owner.api.put(`/portal/${P.key}/settings`, { enabled: false });
    expect((await client.api.get(`/portal/${P.key}`)).status).toBe(404);
  });
});

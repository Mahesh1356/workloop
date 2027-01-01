/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, describe, expect, it } from "vitest";
import { admin, type TestUser } from "../helpers/users";
import { ALLOWED, MEMBER_DEFAULT } from "@/lib/shared/permissions";
import { makeProject, user, type Fixture } from "./integrations-fixtures";

let owner: TestUser;
let adminUser: TestUser;
let dev: TestUser;
let reporter: TestUser;
let viewer: TestUser;
let roles: any[];
const role = (scope: string, key: string) => roles.find((r) => r.scope === scope && r.key === key);
const sorted = (a: string[]) => [...a].sort();
const pver = async (id: string) => (await admin.from("profiles").select("version").eq("user_id", id).single()).data!.version;
const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

describe("roles", () => {
  beforeAll(async () => {
    owner = await user("owner");
    adminUser = await user("admin");
    dev = await user("member", "dev");
    reporter = await user("member", "reporter");
    viewer = await user("member", "viewer");
    const r = await owner.api.get("/roles");
    expect(r.status).toBe(200);
    roles = r.body.roles;
  });

  it("ships Jira-style defaults that match the permission lists in the app", async () => {
    const sys = roles.filter((r) => r.is_system);
    expect(sys.filter((r) => r.scope === "workspace").map((r) => r.key)).toEqual(["owner", "admin", "member", "guest"]);
    expect(sys.filter((r) => r.scope === "project").map((r) => r.key)).toEqual(["project_admin", "developer", "reporter", "viewer"]);
    expect(sorted(role("workspace", "admin").permissions)).toEqual(sorted(ALLOWED.workspace.admin));
    // The built-in Member role doesn't see other people's numbers; admins tick that on a custom role.
    expect(sorted(role("workspace", "member").permissions)).toEqual(sorted(MEMBER_DEFAULT));
    expect(sorted(role("workspace", "guest").permissions)).toEqual(sorted(ALLOWED.workspace.guest));
    expect(sorted(role("project", "project_admin").permissions)).toEqual(sorted(ALLOWED.project.admin));
    // Developer holds everything a member may hold except "Manage automations" (given through a custom role, WL-32).
    expect(sorted(role("project", "developer").permissions)).toEqual(sorted(ALLOWED.project.member.filter((k) => k !== "automations.manage")));
    // Everyone was moved to the matching default role.
    const { data } = await admin.from("profiles").select("user_id,role_id,workspace_role").in("user_id", [owner.id, adminUser.id, dev.id]);
    for (const p of data!) expect(p.role_id).toBe(role("workspace", p.workspace_role).id);
    const me = await dev.api.get("/me");
    expect(sorted(me.body.permissions)).toEqual(sorted(MEMBER_DEFAULT));
  });

  it("keeps Owner locked and permissions within the access level", async () => {
    const o = role("workspace", "owner");
    expect((await owner.api.patch(`/roles/${o.id}`, { version: o.version, name: "Boss" })).status).toBe(400);
    expect((await owner.api.del(`/roles/${role("workspace", "member").id}`)).status).toBe(400);
    const tooMuch = await owner.api.post("/roles", { scope: "workspace", name: `Sneaky ${Date.now()}`, base: "member", permissions: ["people.manage"] });
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.error.message).toMatch(/doesn't allow: people.manage/);
    expect((await owner.api.post("/roles", { scope: "workspace", name: "x", base: "owner", permissions: [] })).status).toBe(400);
    expect((await dev.api.post("/roles", { scope: "project", name: `Nope ${Date.now()}`, base: "viewer", permissions: [] })).status).toBe(403);
  });

  it("a custom workspace role narrows what a person can do, in the API and the database", async () => {
    const made = await owner.api.post("/roles", { scope: "workspace", name: `Contributor ${Date.now()}`, description: "No new projects", base: "member", permissions: ["dashboard.view", "ai.use"] });
    expect(made.status).toBe(201);
    expect((await owner.api.patch(`/admin/people/${viewer.id}`, { version: await pver(viewer.id), role_id: made.body.role.id })).status).toBe(200);
    expect((await viewer.api.get("/me")).body.permissions.sort()).toEqual(["ai.use", "dashboard.view"]);
    const blocked = await viewer.api.post("/projects", { key: `NP${Date.now() % 100000}`.slice(0, 6), name: "Not allowed" });
    expect([403]).toContain(blocked.status);

    // An admin-level role without "Manage people" can't manage people.
    const narrowAdmin = await owner.api.post("/roles", { scope: "workspace", name: `Settings admin ${Date.now()}`, base: "admin", permissions: ["settings.manage", "projects.create"] });
    expect(narrowAdmin.status).toBe(201);
    expect((await owner.api.patch(`/admin/people/${adminUser.id}`, { version: await pver(adminUser.id), role_id: narrowAdmin.body.role.id })).status).toBe(200);
    expect((await adminUser.api.get("/admin/people")).status).toBe(403);
    const roleChange = await adminUser.api.patch(`/admin/people/${dev.id}`, { version: await pver(dev.id), role_id: role("workspace", "admin").id });
    expect(roleChange.status).toBe(403);

    // Deleting the custom role moves its people to the replacement.
    const del = await owner.api.del(`/roles/${made.body.role.id}?replace_with=${role("workspace", "member").id}`);
    expect(del.status).toBe(200);
    const { data: after } = await admin.from("profiles").select("role_id,workspace_role").eq("user_id", viewer.id).single();
    expect(after).toMatchObject({ role_id: role("workspace", "member").id, workspace_role: "member" });
    // Put the admin back and remove the test role.
    expect((await owner.api.patch(`/admin/people/${adminUser.id}`, { version: await pver(adminUser.id), role_id: role("workspace", "admin").id })).status).toBe(200);
    expect((await owner.api.del(`/roles/${narrowAdmin.body.role.id}`)).status).toBe(200);
  });

  describe("project roles", () => {
    let P: Fixture;
    let others: { id: string; number: number };
    let mine: { id: string; number: number };

    beforeAll(async () => {
      P = await makeProject(owner.id, [], "R");
      for (const [u, key] of [[dev, "developer"], [reporter, "reporter"], [viewer, "viewer"]] as const) {
        const { error } = await admin.from("project_members").insert({ project_id: P.id, user_id: u.id, role_id: role("project", key).id });
        if (error) throw error;
      }
      const a = await dev.api.post(`/projects/${P.key}/items`, { title: "Developer's ticket" });
      const b = await reporter.api.post(`/projects/${P.key}/items`, { title: "Reporter's ticket" });
      expect([a.status, b.status]).toEqual([201, 201]);
      others = a.body.item;
      mine = b.body.item;
    });

    it("syncs the access level from the role and reports permissions on the project", async () => {
      const { data } = await admin.from("project_members").select("user_id,role").eq("project_id", P.id).in("user_id", [dev.id, reporter.id, viewer.id]);
      const lvl = Object.fromEntries(data!.map((r) => [r.user_id, r.role]));
      expect(lvl).toEqual({ [dev.id]: "member", [reporter.id]: "member", [viewer.id]: "viewer" });
      const d = await reporter.api.get(`/projects/${P.key}`);
      expect(sorted(d.body.my_permissions)).toEqual(["comments.add", "tickets.create", "tickets.edit_own"]);
      expect(d.body.members.every((m: any) => typeof m.role_id === "string")).toBe(true);
    });

    it("Reporter creates and edits own tickets but can't change others' or move status", async () => {
      const created = await reporter.api.post(`/projects/${P.key}/items`, { title: "Reported bug" });
      expect(created.status).toBe(201);
      const ver = async (id: string) => (await admin.from("work_items").select("version").eq("id", id).single()).data!.version;
      const ownEdit = await reporter.api.patch(`/items/${mine.id}`, { version: await ver(mine.id), title: "Better title" });
      expect(ownEdit.status).toBe(200);
      const edit = await reporter.api.patch(`/items/${others.id}`, { version: await ver(others.id), title: "Hijack" });
      expect(edit.status).toBe(403);
      expect(edit.body.error.message).toMatch(/project role doesn't allow editing tickets created by others/);
      const move = await reporter.api.patch(`/items/${mine.id}`, { version: await ver(mine.id), status_id: P.statuses.done });
      expect(move.status).toBe(403);
      expect(move.body.error.message).toMatch(/moving tickets to another status/);
    });

    it("Viewer comments but can't create; Developer does both", async () => {
      expect((await viewer.api.post(`/projects/${P.key}/items`, { title: "No" })).status).toBe(403);
      expect((await viewer.api.post(`/items/${others.id}/comments`, { body: doc("Looks good") })).status).toBe(201);
      expect((await dev.api.post(`/projects/${P.key}/items`, { title: "Yes" })).status).toBe(201);
    });

    it("a custom project role without sprint planning can't create sprints", async () => {
      const qa = await owner.api.post("/roles", { scope: "project", name: `QA ${Date.now()}`, base: "member", permissions: ["tickets.create", "tickets.edit", "tickets.transition", "comments.add"] });
      expect(qa.status).toBe(201);
      const members = (await owner.api.get(`/projects/${P.key}/members`)).body.members;
      const devRow = members.find((m: any) => m.user_id === dev.id);
      expect((await owner.api.patch(`/projects/${P.key}/members/${devRow.id}`, { version: devRow.version, role_id: qa.body.role.id })).status).toBe(200);
      const sprint = await dev.api.post(`/projects/${P.key}/sprints`, { name: "Sprint X" });
      expect(sprint.status).toBe(403);
      expect(sprint.body.error.message).toMatch(/managing sprints/);
      expect((await owner.api.del(`/roles/${qa.body.role.id}`)).status).toBe(400); // still in use
      expect((await owner.api.del(`/roles/${qa.body.role.id}?replace_with=${role("project", "developer").id}`)).status).toBe(200);
    });
  });
});

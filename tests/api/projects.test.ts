import { beforeAll, describe, expect, it } from "vitest";
import { admin, createRoleSet, uniqueKey } from "../helpers/users";

type Roles = Awaited<ReturnType<typeof createRoleSet>>;
let r: Roles;
let wsKey: string; // workspace-visible project created by member
let privKey: string; // private project created by member
const timings: Record<string, string | null> = {};

beforeAll(async () => {
  // All local test runs sign in from the same IP; clear the shared sign-in counters first.
  await admin.from("rate_limit_hits").delete().like("key", "signin:%");
  r = await createRoleSet();
});

async function create(api: Roles["member"]["api"], body: Record<string, unknown>) {
  return api.post("/projects", body);
}

describe("projects: create", () => {
  it("lets a member create a project with defaults (201)", async () => {
    wsKey = uniqueKey("W");
    const res = await create(r.member.api, { name: "Website relaunch", key: wsKey.toLowerCase(), method: "kanban", icon: "rocket", color: "#3b82f6" });
    expect(res.status).toBe(201);
    expect(res.body.project.key).toBe(wsKey);
    expect(res.body.project.method).toBe("kanban");
    expect(res.body.project.visibility).toBe("workspace");
    expect(res.body.project.lead_id).toBe(r.member.id);
  });

  it("creates a private scrum project with a custom scale", async () => {
    privKey = uniqueKey("P");
    const res = await create(r.member.api, { name: "Secret", key: privKey, visibility: "private", point_scale: [8, 1, 2, 3], sprint_days: 7 });
    expect(res.status).toBe(201);
    expect(res.body.project.point_scale).toEqual([1, 2, 3, 8]);
    expect(res.body.project.sprint_days).toBe(7);
  });

  it("refuses guests (403) and signed-out callers (401)", async () => {
    expect((await create(r.guest.api, { name: "Nope", key: uniqueKey("G") })).status).toBe(403);
    expect((await create(r.anon, { name: "Nope", key: uniqueKey("A") })).status).toBe(401);
  });

  it("returns 409 with a friendly message on a duplicate key", async () => {
    const res = await create(r.member2.api, { name: "Clash", key: wsKey });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/already used/);
  });

  it("validates the key", async () => {
    const res = await create(r.member.api, { name: "Bad", key: "1AB" });
    expect(res.status).toBe(400);
  });
});

describe("projects: visibility", () => {
  it("returns the full payload in one call to the creator", async () => {
    const res = await r.member.api.get(`/projects/${wsKey}`);
    timings["GET /projects/[key]"] = res.headers.get("server-timing");
    expect(res.status).toBe(200);
    expect(res.body.my_role).toBe("admin");
    expect(res.body.statuses).toHaveLength(5); // kanban template
    expect(res.body.types.map((t: { name: string }) => t.name)).toContain("Bug");
    expect(res.body.members).toHaveLength(1);
    expect(res.body.members[0].user.display_name).toBeTruthy();
    expect(Array.isArray(res.body.labels)).toBe(true);
    expect(Array.isArray(res.body.fields)).toBe(true);
  });

  it("hides a private project from non-members", async () => {
    expect((await r.member2.api.get(`/projects/${privKey}`)).status).toBe(404);
    const list = await r.member2.api.get("/projects");
    expect(list.body.projects.map((p: { key: string }) => p.key)).not.toContain(privKey);
    // workspace admins see everything
    expect((await r.admin.api.get(`/projects/${privKey}`)).status).toBe(200);
  });

  it("shows a workspace project to members (as member) but not to guests", async () => {
    const m2 = await r.member2.api.get(`/projects/${wsKey}`);
    expect(m2.status).toBe(200);
    expect(m2.body.my_role).toBe("member");
    expect((await r.guest.api.get(`/projects/${wsKey}`)).status).toBe(404);
    const list = await r.guest.api.get("/projects?view=overview");
    expect(list.body.projects.map((p: { key: string }) => p.key)).not.toContain(wsKey);
  });

  it("lists projects with counts in the overview view", async () => {
    const res = await r.member.api.get("/projects?view=overview");
    expect(res.status).toBe(200);
    const p = res.body.projects.find((x: { key: string }) => x.key === wsKey);
    expect(p.open_count).toBe(0);
    expect(p.member_count).toBe(1);
    expect(p.my_role).toBe("admin");
  });
});

describe("projects: members and roles", () => {
  let guestMemberId: string;
  let m2MemberId: string;

  it("project admin can add people; others can't", async () => {
    const add = await r.member.api.post(`/projects/${wsKey}/members`, { user_id: r.guest.id, role: "viewer" });
    expect(add.status).toBe(201);
    guestMemberId = add.body.member.id;
    const dup = await r.member.api.post(`/projects/${wsKey}/members`, { user_id: r.guest.id, role: "member" });
    expect(dup.status).toBe(409);
    // member2 is only an implicit member of this workspace project
    const denied = await r.member2.api.post(`/projects/${wsKey}/members`, { user_id: r.member2.id, role: "admin" });
    expect(denied.status).toBe(403);
  });

  it("a guest added as viewer can read but not edit", async () => {
    const g = await r.guest.api.get(`/projects/${wsKey}`);
    expect(g.status).toBe(200);
    expect(g.body.my_role).toBe("viewer");
    const patch = await r.guest.api.patch(`/projects/${wsKey}`, { version: g.body.project.version, name: "Hacked" });
    expect(patch.status).toBe(403);
    expect((await r.guest.api.post(`/projects/${wsKey}/statuses`, { name: "X" })).status).toBe(403);
    expect((await r.guest.api.post(`/projects/${wsKey}/labels`, { name: "x" })).status).toBe(403);
  });

  it("a viewer of a private project cannot edit", async () => {
    const add = await r.member.api.post(`/projects/${privKey}/members`, { user_id: r.member2.id, role: "viewer" });
    expect(add.status).toBe(201);
    m2MemberId = add.body.member.id;
    const g = await r.member2.api.get(`/projects/${privKey}`);
    expect(g.body.my_role).toBe("viewer");
    expect((await r.member2.api.patch(`/projects/${privKey}`, { version: g.body.project.version, name: "x" })).status).toBe(403);
    expect((await r.member2.api.post(`/projects/${privKey}/archive`)).status).toBe(403);
    expect((await r.member2.api.del(`/projects/${privKey}`)).status).toBe(403);
  });

  it("project admin can change roles with version checks", async () => {
    const list = await r.member.api.get(`/projects/${privKey}/members`);
    const row = list.body.members.find((m: { id: string }) => m.id === m2MemberId);
    const up = await r.member.api.patch(`/projects/${privKey}/members/${m2MemberId}`, { version: row.version, role: "admin" });
    expect(up.status).toBe(200);
    expect(up.body.member.role).toBe("admin");
    const stale = await r.member.api.patch(`/projects/${privKey}/members/${m2MemberId}`, { version: row.version, role: "member" });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("version_conflict");
    // now member2 is admin: can edit
    const g = await r.member2.api.get(`/projects/${privKey}`);
    expect(g.body.my_role).toBe("admin");
  });

  it("the last project admin can't be removed or demoted", async () => {
    const list = await r.member.api.get(`/projects/${wsKey}/members`);
    const me = list.body.members.find((m: { user_id: string }) => m.user_id === r.member.id);
    const del = await r.member.api.del(`/projects/${wsKey}/members/${me.id}`);
    expect(del.status).toBe(400);
    expect(del.body.error.message).toMatch(/at least one admin/);
    const demote = await r.member.api.patch(`/projects/${wsKey}/members/${me.id}`, { version: me.version, role: "viewer" });
    expect(demote.status).toBe(400);
    // removing a non-admin works
    expect((await r.member.api.del(`/projects/${wsKey}/members/${guestMemberId}`)).status).toBe(200);
    expect((await r.guest.api.get(`/projects/${wsKey}`)).status).toBe(404);
  });
});

describe("projects: settings", () => {
  it("project admin can update settings; stale version gives 409", async () => {
    const g = await r.member.api.get(`/projects/${wsKey}`);
    const v = g.body.project.version;
    const ok = await r.member.api.patch(`/projects/${wsKey}`, { version: v, name: "Website 2.0", description: "New site", sprint_days: 10 });
    expect(ok.status).toBe(200);
    expect(ok.body.project.name).toBe("Website 2.0");
    const stale = await r.member.api.patch(`/projects/${wsKey}`, { version: v, name: "Old" });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("version_conflict");
    expect(stale.body.error.details.current.name).toBe("Website 2.0");
  });

  it("a workspace member (implicit member role) cannot change settings", async () => {
    const g = await r.member2.api.get(`/projects/${wsKey}`);
    const res = await r.member2.api.patch(`/projects/${wsKey}`, { version: g.body.project.version, name: "nope" });
    expect(res.status).toBe(403);
  });

  it("key change keeps the old key working as an alias", async () => {
    const newKey = uniqueKey("N");
    const res = await r.member.api.post(`/projects/${wsKey}/key`, { key: newKey });
    expect(res.status).toBe(200);
    expect(res.body.project.key).toBe(newKey);
    const old = await r.member.api.get(`/projects/${wsKey}`);
    expect(old.status).toBe(200);
    expect(old.body.via_alias).toBe(true);
    expect(old.body.project.key).toBe(newKey);
    // the old key can't be taken by a new project's lookups (real keys win), and duplicates are refused
    const clash = await r.member.api.post(`/projects/${newKey}/key`, { key: privKey });
    expect(clash.status).toBe(409);
    wsKey = newKey;
  });

  it("archive, trash and restore", async () => {
    expect((await r.member.api.post(`/projects/${privKey}/archive`)).status).toBe(200);
    let list = await r.member.api.get("/projects");
    expect(list.body.projects.map((p: { key: string }) => p.key)).not.toContain(privKey);
    list = await r.member.api.get("/projects?include_archived=1");
    expect(list.body.projects.map((p: { key: string }) => p.key)).toContain(privKey);
    expect((await r.member.api.post(`/projects/${privKey}/restore`)).status).toBe(200);

    expect((await r.member.api.del(`/projects/${privKey}`)).status).toBe(200);
    const ov = await r.member.api.get("/projects?view=overview");
    expect(ov.body.projects.find((p: { key: string }) => p.key === privKey).deleted_at).toBeTruthy();
    const res = await r.member.api.post(`/projects/${privKey}/restore`);
    expect(res.status).toBe(200);
    expect(res.body.project.deleted_at).toBeNull();
  });

  it("trashed projects are hidden from everyone but project admins", async () => {
    const k = uniqueKey("X");
    expect((await create(r.member.api, { name: "Throwaway", key: k })).status).toBe(201);
    expect((await r.member2.api.get(`/projects/${k}`)).status).toBe(200);
    expect((await r.member.api.del(`/projects/${k}`)).status).toBe(200);
    expect((await r.member2.api.get(`/projects/${k}`)).status).toBe(404);
    expect((await r.member2.api.get(`/projects/${k}/summary`)).status).toBe(404);
    const g = await r.member.api.get(`/projects/${k}`);
    expect(g.status).toBe(200);
    expect(g.body.project.deleted_at).toBeTruthy();
  });
});

describe("projects: workflow configuration", () => {
  let statuses: { id: string; name: string; version: number; category: string }[];
  let itemId: string;

  it("project admin can add, rename and reorder statuses", async () => {
    const add = await r.member.api.post(`/projects/${wsKey}/statuses`, { name: "QA", category: "in_progress", color: "#0ea5e9", wip_limit: 3 });
    expect(add.status).toBe(201);
    expect(add.body.item.position).toBe(5);
    const ren = await r.member.api.patch(`/projects/${wsKey}/statuses/${add.body.item.id}`, { version: add.body.item.version, name: "Testing" });
    expect(ren.status).toBe(200);
    expect(ren.body.item.name).toBe("Testing");
    const list = await r.member.api.get(`/projects/${wsKey}/statuses`);
    statuses = list.body.items;
    const ids = statuses.map((s) => s.id).reverse();
    const re = await r.member.api.post(`/projects/${wsKey}/statuses/reorder`, { ids });
    expect(re.status).toBe(200);
    const after = await r.member.api.get(`/projects/${wsKey}/statuses`);
    expect(after.body.items.map((s: { id: string }) => s.id)).toEqual(ids);
    // a non-admin member can't
    expect((await r.member2.api.post(`/projects/${wsKey}/statuses/reorder`, { ids })).status).toBe(403);
  });

  it("deleting a status with tickets requires a target and moves them", async () => {
    const g = await r.member.api.get(`/projects/${wsKey}`);
    const from = g.body.statuses.find((s: { name: string }) => s.name === "To do");
    const to = g.body.statuses.find((s: { name: string }) => s.name === "Done");
    const type = g.body.types.find((t: { name: string }) => t.name === "Task");
    const ins = await admin
      .from("work_items")
      .insert({ project_id: g.body.project.id, number: 1000, type_id: type.id, title: "Move me", status_id: from.id, rank: "a0", reporter_id: r.member.id })
      .select("id")
      .single();
    expect(ins.error).toBeNull();
    itemId = ins.data!.id;

    const noTarget = await r.member.api.del(`/projects/${wsKey}/statuses/${from.id}`);
    expect(noTarget.status).toBe(400);
    expect(noTarget.body.error.message).toMatch(/move them/);
    expect((await r.member2.api.del(`/projects/${wsKey}/statuses/${from.id}?move_to=${to.id}`)).status).toBe(403);
    const ok = await r.member.api.del(`/projects/${wsKey}/statuses/${from.id}?move_to=${to.id}`);
    expect(ok.status).toBe(200);
    expect(ok.body.moved).toBe(1);
    const item = await admin.from("work_items").select("status_id").eq("id", itemId).single();
    expect(item.data!.status_id).toBe(to.id);
  });

  it("types: add, hide, delete with move", async () => {
    const add = await r.member.api.post(`/projects/${wsKey}/types`, { name: "Spike", icon: "flask-conical", color: "#f97316" });
    expect(add.status).toBe(201);
    const hide = await r.member.api.patch(`/projects/${wsKey}/types/${add.body.item.id}`, { version: add.body.item.version, hidden: true });
    expect(hide.body.item.hidden).toBe(true);
    const g = await r.member.api.get(`/projects/${wsKey}`);
    const task = g.body.types.find((t: { name: string }) => t.name === "Task");
    expect((await r.member.api.del(`/projects/${wsKey}/types/${task.id}`)).status).toBe(400); // has a ticket
    expect((await r.member.api.del(`/projects/${wsKey}/types/${task.id}?move_to=${add.body.item.id}`)).status).toBe(200);
  });

  it("labels: members can manage them, duplicates are refused", async () => {
    const add = await r.member2.api.post(`/projects/${wsKey}/labels`, { name: "frontend", color: "#22c55e" });
    expect(add.status).toBe(201);
    expect((await r.member2.api.post(`/projects/${wsKey}/labels`, { name: "Frontend" })).status).toBe(409);
    const ren = await r.member2.api.patch(`/projects/${wsKey}/labels/${add.body.item.id}`, { version: add.body.item.version, name: "web" });
    expect(ren.status).toBe(200);
    expect((await r.member2.api.del(`/projects/${wsKey}/labels/${add.body.item.id}`)).status).toBe(200);
  });

  it("custom fields: create select field, edit options, reorder, delete", async () => {
    const bad = await r.member.api.post(`/projects/${wsKey}/fields`, { name: "Env", kind: "select" });
    expect(bad.status).toBe(400);
    const add = await r.member.api.post(`/projects/${wsKey}/fields`, { name: "Env", kind: "select", options: [{ id: "a", label: "Prod" }] });
    expect(add.status).toBe(201);
    const add2 = await r.member.api.post(`/projects/${wsKey}/fields`, { name: "Customer", kind: "text" });
    expect(add2.body.item.position).toBe(1);
    const upd = await r.member.api.patch(`/projects/${wsKey}/fields/${add.body.item.id}`, {
      version: add.body.item.version,
      options: [{ id: "a", label: "Prod" }, { id: "b", label: "Staging" }],
    });
    expect(upd.body.item.options).toHaveLength(2);
    expect((await r.member.api.post(`/projects/${wsKey}/fields/reorder`, { ids: [add2.body.item.id, add.body.item.id] })).status).toBe(200);
    expect((await r.member2.api.post(`/projects/${wsKey}/fields`, { name: "x", kind: "text" })).status).toBe(403);
    expect((await r.member.api.del(`/projects/${wsKey}/fields/${add2.body.item.id}`)).status).toBe(200);
  });
});

describe("projects: summary and activity", () => {
  it("returns the overview numbers computed in Postgres", async () => {
    const res = await r.member.api.get(`/projects/${wsKey}/summary`);
    timings["GET /projects/[key]/summary"] = res.headers.get("server-timing");
    expect(res.status).toBe(200);
    expect(res.body.summary.total).toBe(1);
    expect(res.body.summary.done).toBe(1);
    expect(res.body.by_status.length).toBeGreaterThan(0);
    expect(res.body.active_sprint).toBeNull();
    expect(Array.isArray(res.body.milestones)).toBe(true);
    expect(res.body.workload[0].done).toBe(1);
  });

  it("guests without access get 404 on summary and activity", async () => {
    expect((await r.guest.api.get(`/projects/${wsKey}/summary`)).status).toBe(404);
    expect((await r.guest.api.get(`/projects/${wsKey}/activity`)).status).toBe(404);
  });

  it("returns paginated activity with actor names", async () => {
    const page = await r.member.api.get(`/projects/${wsKey}/activity?limit=3`);
    expect(page.status).toBe(200);
    expect(page.body.activity).toHaveLength(3);
    expect(page.body.activity[0].actor_name).toBeTruthy();
    expect(page.body.next).toBeTruthy();
    const next = await r.member.api.get(
      `/projects/${wsKey}/activity?limit=3&before_at=${encodeURIComponent(page.body.next.before_at)}&before_id=${page.body.next.before_id}`,
    );
    expect(next.status).toBe(200);
    const ids = new Set(page.body.activity.map((a: { id: string }) => a.id));
    for (const a of next.body.activity) expect(ids.has(a.id)).toBe(false);
  });

  it("reports CPU time", () => {
    console.log("[projects] Server-Timing", timings);
    expect(timings["GET /projects/[key]"]).toMatch(/cpu;dur=/);
  });
});

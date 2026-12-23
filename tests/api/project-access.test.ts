import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { admin, makeApi, uniqueKey, type TestUser } from "../helpers/users";
import { user } from "./integrations-fixtures";

const DB_URL = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const tokenOf = (link: string) => link.split("/invite/")[1]!;
const email = (tag: string) => `pa-${tag}-${Math.random().toString(36).slice(2, 8)}@test.workloop.dev`;

/** Project access: members see all workspace projects, or only the ones chosen for them. */
describe("member project access", () => {
  let owner: TestUser;
  let everyone: TestUser;
  let picky: TestUser;
  let keys: { a: string; b: string; priv: string; later: string };

  async function project(prefix: string, visibility: "workspace" | "private") {
    const key = uniqueKey(prefix);
    const r = await owner.api.post("/projects", { key, name: `Access ${key}`, visibility });
    expect(r.status).toBe(201);
    return key;
  }
  const canOpen = async (u: TestUser, key: string) => (await u.api.get(`/projects/${key}`)).status === 200;
  const listed = async (u: TestUser) => ((await u.api.get("/projects")).body.projects as { key: string }[]).map((p) => p.key);

  beforeAll(async () => {
    owner = await user("owner");
    everyone = await user("member", "all");
    picky = await user("member", "picky");
    keys = { a: await project("PA", "workspace"), b: await project("PB", "workspace"), priv: await project("PP", "private"), later: "" };
  });
  afterAll(async () => {
    await admin.from("profiles").update({ project_access: "all" }).in("user_id", [everyone.id, picky.id]);
  });

  it("members see every workspace project by default, but not private ones", async () => {
    expect(await canOpen(everyone, keys.a)).toBe(true);
    expect(await canOpen(everyone, keys.b)).toBe(true);
    expect(await canOpen(everyone, keys.priv)).toBe(false);
  });

  it("switching a member to selected projects limits them to the chosen ones", async () => {
    const list = await owner.api.get(`/admin/people/${picky.id}/projects`);
    expect(list.status).toBe(200);
    expect(list.body.person.project_access).toBe("all");
    const r = await owner.api.put(`/admin/people/${picky.id}/projects`, { version: list.body.person.version, project_access: "selected", project_ids: [list.body.projects.find((p: { key: string }) => p.key === keys.a).id] });
    expect(r.status).toBe(200);
    expect(await canOpen(picky, keys.a)).toBe(true);
    expect(await canOpen(picky, keys.b)).toBe(false);
    expect(await listed(picky)).toContain(keys.a);
    expect(await listed(picky)).not.toContain(keys.b);
    // The database enforces it too: no tickets in a project they can't open.
    expect((await picky.api.post(`/projects/${keys.b}/items`, { title: "Sneaky" })).status).toBeGreaterThanOrEqual(400);
  });

  it("projects created later reach 'all' members, but not 'selected' ones", async () => {
    keys.later = await project("PL", "workspace");
    expect(await canOpen(everyone, keys.later)).toBe(true);
    expect(await canOpen(picky, keys.later)).toBe(false);
  });

  it("only people who manage people can change someone's project access", async () => {
    const me = (await admin.from("profiles").select("version").eq("user_id", everyone.id).single()).data!;
    const r = await everyone.api.put(`/admin/people/${picky.id}/projects`, { version: me.version, project_access: "all" });
    expect(r.status).toBe(403);
    // Not even directly in the database, as themselves.
    const c = new pg.Client({ connectionString: DB_URL });
    await c.connect();
    try {
      await c.query("begin");
      await c.query("set local role authenticated");
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role: "authenticated", sub: picky.id, aal: "aal1" })]);
      await expect(c.query("update public.profiles set project_access = 'all' where user_id = $1", [picky.id])).rejects.toThrow(/project access/);
    } finally {
      await c.query("rollback").catch(() => {});
      await c.end();
    }
    expect((await admin.from("profiles").select("project_access").eq("user_id", picky.id).single()).data!.project_access).toBe("selected");
  });

  it("switching back to all projects opens them again, and the change is recorded", async () => {
    const list = await owner.api.get(`/admin/people/${picky.id}/projects`);
    const r = await owner.api.put(`/admin/people/${picky.id}/projects`, { version: list.body.person.version, project_access: "all" });
    expect(r.status).toBe(200);
    expect(await canOpen(picky, keys.b)).toBe(true);
    expect(await canOpen(picky, keys.later)).toBe(true);
    const { data: log } = await admin.from("activity_log").select("id").eq("entity_type", "profiles").eq("entity_id", picky.id).limit(5);
    expect((log ?? []).length).toBeGreaterThan(0);
  });

  it("admins can't be limited to selected projects", async () => {
    const list = await owner.api.get(`/admin/people/${owner.id}/projects`);
    const r = await owner.api.put(`/admin/people/${owner.id}/projects`, { version: list.body.person.version, project_access: "selected", project_ids: [] });
    expect(r.status).toBe(400);
  });

  it("an invite can give a new member only selected projects", async () => {
    const { data: a } = await admin.from("projects").select("id").eq("key", keys.a).single();
    expect((await owner.api.post("/invites", { role: "member", project_access: "selected", project_ids: [] })).status).toBe(400);
    const inv = await owner.api.post("/invites", { role: "member", project_access: "selected", project_ids: [a!.id] });
    expect(inv.status).toBe(201);
    expect(inv.body.invite.project_access).toBe("selected");
    const joiner = makeApi();
    const acc = await joiner.post("/invites/accept", { token: tokenOf(inv.body.link), displayName: "Picked Projects", email: email("join"), password: "joiner-password-1" });
    expect(acc.status).toBe(200);
    expect((await joiner.get(`/projects/${keys.a}`)).status).toBe(200);
    expect((await joiner.get(`/projects/${keys.b}`)).status).not.toBe(200);
    const me = await joiner.get("/me");
    await admin.from("profiles").update({ deactivated_at: new Date().toISOString() }).eq("user_id", me.body.user.user_id);
  });

  it("a plain member invite still gives all projects", async () => {
    const inv = await owner.api.post("/invites", { role: "member" });
    expect(inv.status).toBe(201);
    expect(inv.body.invite.project_access).toBe("all");
  });
});

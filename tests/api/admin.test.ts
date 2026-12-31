/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { admin, createRoleSet, makeApi, uniqueKey } from "../helpers/users";

type Roles = Awaited<ReturnType<typeof createRoleSet>>;

const DB_URL = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const run = Math.random().toString(36).slice(2, 8);
const email = (label: string) => `${label}-${run}-${Math.random().toString(36).slice(2, 6)}@test.workloop.dev`;

/** Every local test shares one IP: clear the counters this file uses. */
async function resetLimits() {
  await admin.from("rate_limit_hits").delete().like("key", "signin:%");
  await admin.from("rate_limit_hits").delete().like("key", "invite:%");
}

const tokenOf = (link: string) => link.split("/invite/")[1]!;

describe("workspace admin API", () => {
  let r: Roles;

  beforeAll(async () => {
    await resetLimits();
    r = await createRoleSet();
    await resetLimits();
  });

  describe("invites", () => {
    it("lets admins create invite links and refuses members, guests and signed-out callers", async () => {
      const ok = await r.admin.api.post("/invites", { role: "member" });
      expect(ok.status).toBe(201);
      expect(ok.body.link).toMatch(/\/invite\/[A-Za-z0-9_-]{30,}$/);
      expect(ok.body.invite.token_hash).toBeUndefined();
      const { data } = await admin.from("invites").select("token_hash,expires_at").eq("id", ok.body.invite.id).single();
      expect(data!.token_hash).not.toContain(tokenOf(ok.body.link)); // only the hash is stored
      const days = (new Date(data!.expires_at).getTime() - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(6.9);
      expect(days).toBeLessThan(7.1);

      expect((await r.member.api.post("/invites", { role: "member" })).status).toBe(403);
      expect((await r.guest.api.post("/invites", { role: "member" })).status).toBe(403);
      expect((await r.anon.post("/invites", { role: "member" })).status).toBe(401);
      expect((await r.admin.api.post("/invites", { role: "owner" })).status).toBe(400);
      expect((await r.member.api.get("/invites")).status).toBe(403);
      const list = await r.admin.api.get("/invites");
      expect(list.status).toBe(200);
      expect(list.body.invites.find((i: any) => i.id === ok.body.invite.id)?.status).toBe("pending");
    });

    it("accepting creates the account with the invite's role, signs in, and works only once", async () => {
      const inv = await r.admin.api.post("/invites", { role: "admin" });
      const token = tokenOf(inv.body.link);
      const check = await makeApi().get(`/invites/check?token=${token}`);
      expect(check.status).toBe(200);
      expect(Object.keys(check.body).sort()).toEqual(["email", "role", "workspace"]);
      expect(check.body.role).toBe("admin");

      const joiner = makeApi();
      const e = email("joiner");
      const acc = await joiner.post("/invites/accept", { token, displayName: "New Admin", email: e, password: "joiner-password-1" });
      expect(acc.status).toBe(200);
      expect(acc.body.signedIn).toBe(true);
      const me = await joiner.get("/me");
      expect(me.status).toBe(200);
      expect(me.body.user.workspace_role).toBe("admin");
      expect(me.body.user.email).toBe(e);
      // Recovery codes are made with the account and shown once (WL-74).
      expect(acc.body.recoveryCodes).toHaveLength(10);
      expect(me.body.user.recoveryCodesLeft).toBe(10);

      const again = await makeApi().post("/invites/accept", { token, displayName: "Second", email: email("second"), password: "another-password-1" });
      expect(again.status).toBe(403);
      expect((await makeApi().get(`/invites/check?token=${token}`)).status).toBe(403);
      const list = await r.admin.api.get("/invites");
      expect(list.body.invites.find((i: any) => i.id === inv.body.invite.id)?.status).toBe("accepted");
    });

    it("rejects expired, revoked, unknown and wrong-email invites", async () => {
      const expired = await r.admin.api.post("/invites", { role: "member" });
      await admin.from("invites").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", expired.body.invite.id);
      const e1 = await makeApi().post("/invites/accept", { token: tokenOf(expired.body.link), displayName: "Late", email: email("late"), password: "late-password-12" });
      expect(e1.status).toBe(403);
      expect(e1.body.error.message).toMatch(/expired/);

      const revoked = await r.admin.api.post("/invites", { role: "member" });
      expect((await r.member.api.del(`/invites/${revoked.body.invite.id}`)).status).toBe(403);
      expect((await r.admin.api.del(`/invites/${revoked.body.invite.id}`)).status).toBe(200);
      const e2 = await makeApi().post("/invites/accept", { token: tokenOf(revoked.body.link), displayName: "Rev", email: email("rev"), password: "rev-password-123" });
      expect(e2.status).toBe(403);
      expect(e2.body.error.message).toMatch(/cancelled/);

      const unknown = await makeApi().post("/invites/accept", { token: "x".repeat(43), displayName: "No", email: email("no"), password: "no-password-123" });
      expect(unknown.status).toBe(404);

      const target = email("target");
      const withEmail = await r.admin.api.post("/invites", { role: "member", email: target });
      const e3 = await makeApi().post("/invites/accept", { token: tokenOf(withEmail.body.link), displayName: "Wrong", email: email("wrong"), password: "wrong-password-1" });
      expect(e3.status).toBe(400);
      const check = await makeApi().get(`/invites/check?token=${tokenOf(withEmail.body.link)}`);
      expect(check.body.email).toBe(target);
      // still usable by the right person after the mismatch
      const ok = await makeApi().post("/invites/accept", { token: tokenOf(withEmail.body.link), displayName: "Right", email: target.toUpperCase(), password: "right-password-1" });
      expect(ok.status).toBe(200);

      // an email that already has an account is told to sign in
      const dup = await r.admin.api.post("/invites", { role: "member" });
      const e4 = await makeApi().post("/invites/accept", { token: tokenOf(dup.body.link), displayName: "Dup", email: r.member.email, password: "dup-password-123" });
      expect(e4.status).toBe(409);
      expect(e4.body.error.message).toMatch(/sign in/i);
    });

    it("a guest invited to one project sees only that project", async () => {
      const p1 = await r.owner.api.post("/projects", { key: uniqueKey("G"), name: "Guest one", visibility: "private" });
      const p2 = await r.owner.api.post("/projects", { key: uniqueKey("G"), name: "Guest two", visibility: "workspace" });
      expect(p1.status).toBe(201);
      expect(p2.status).toBe(201);
      expect((await r.admin.api.post("/invites", { role: "member", project_ids: [p1.body.project.id] })).status).toBe(400);
      const inv = await r.admin.api.post("/invites", { role: "guest", project_ids: [p1.body.project.id], project_role: "member" });
      expect(inv.status).toBe(201);
      const g = makeApi();
      const acc = await g.post("/invites/accept", { token: tokenOf(inv.body.link), displayName: "Client", email: email("client"), password: "client-password1" });
      expect(acc.status).toBe(200);
      const list = await g.get("/projects");
      expect(list.status).toBe(200);
      expect(list.body.projects.map((p: any) => p.id)).toEqual([p1.body.project.id]);
      expect(list.body.projects[0].my_role).toBe("member");
      expect((await g.get(`/projects/${p2.body.project.key}`)).status).toBeGreaterThanOrEqual(403);
    });
  });

  describe("people", () => {
    it("lists people for admins only", async () => {
      const a = await r.admin.api.get("/admin/people");
      expect(a.status).toBe(200);
      const row = a.body.people.find((p: any) => p.user_id === r.member.id);
      expect(row).toMatchObject({ workspace_role: "member", mfa_enabled: false });
      expect(row).toHaveProperty("last_sign_in_at");
      expect((await r.member.api.get("/admin/people")).status).toBe(403);
      expect((await r.guest.api.get("/admin/people")).status).toBe(403);
      expect((await r.anon.get("/admin/people")).status).toBe(401);
    });

    it("enforces role change rules", async () => {
      const ver = async (id: string) => (await admin.from("profiles").select("version").eq("user_id", id).single()).data!.version;
      // admins can't create owners, members can't change roles
      expect((await r.admin.api.patch(`/admin/people/${r.member.id}`, { version: await ver(r.member.id), role: "owner" })).status).toBe(403);
      expect((await r.member.api.patch(`/admin/people/${r.member2.id}`, { version: await ver(r.member2.id), role: "admin" })).status).toBe(403);
      // admins can't change an owner (database guard)
      expect((await r.admin.api.patch(`/admin/people/${r.owner.id}`, { version: await ver(r.owner.id), role: "member" })).status).toBe(403);
      // admins promote / demote members and guests
      const up = await r.admin.api.patch(`/admin/people/${r.member2.id}`, { version: await ver(r.member2.id), role: "admin" });
      expect(up.status).toBe(200);
      expect(up.body.person.workspace_role).toBe("admin");
      const down = await r.admin.api.patch(`/admin/people/${r.member2.id}`, { version: up.body.person.version, role: "member" });
      expect(down.status).toBe(200);
      // stale version
      expect((await r.admin.api.patch(`/admin/people/${r.member2.id}`, { version: up.body.person.version, role: "guest" })).status).toBe(409);
      // owners can make owners
      const own = await r.owner.api.patch(`/admin/people/${r.member2.id}`, { version: await ver(r.member2.id), role: "owner" });
      expect(own.status).toBe(200);
      const back = await r.owner.api.patch(`/admin/people/${r.member2.id}`, { version: own.body.person.version, role: "member" });
      expect(back.status).toBe(200);
      // transfer ownership is owner-only
      expect((await r.admin.api.post(`/admin/people/${r.member2.id}/transfer-ownership`)).status).toBe(403);
    });

    it("the last owner can't step down (database guard)", async () => {
      const c = new pg.Client({ connectionString: DB_URL });
      await c.connect();
      try {
        await c.query("begin");
        // Inside this transaction only: make r.owner the single owner.
        await c.query("update public.profiles set workspace_role = 'admin' where workspace_role = 'owner' and user_id <> $1", [r.owner.id]);
        await c.query("set local role authenticated");
        await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role: "authenticated", sub: r.owner.id, aal: "aal1" })]);
        await expect(c.query("update public.profiles set workspace_role = 'admin' where user_id = $1", [r.owner.id])).rejects.toThrow(/at least one owner/);
      } finally {
        await c.query("rollback").catch(() => {});
        await c.end();
      }
    });

    it("deactivating someone blocks their session and sign-in; reactivating restores sign-in", async () => {
      const ver = async () => (await admin.from("profiles").select("version").eq("user_id", r.guest.id).single()).data!.version;
      expect((await r.admin.api.patch(`/admin/people/${r.admin.id}`, { version: 1, deactivated: true })).status).toBe(400);
      const off = await r.admin.api.patch(`/admin/people/${r.guest.id}`, { version: await ver(), deactivated: true });
      expect(off.status).toBe(200);
      expect(off.body.person.deactivated_at).toBeTruthy();
      expect((await r.guest.api.get("/me")).status).toBe(401);
      await resetLimits();
      const signIn = await makeApi().post("/auth/sign-in", { email: r.guest.email, password: r.guest.password });
      expect(signIn.status).toBe(403);
      const on = await r.admin.api.patch(`/admin/people/${r.guest.id}`, { version: await ver(), deactivated: false });
      expect(on.status).toBe(200);
      await resetLimits();
      const again = makeApi();
      expect((await again.post("/auth/sign-in", { email: r.guest.email, password: r.guest.password })).status).toBe(200);
      expect((await again.get("/me")).status).toBe(200);
    });
  });

  describe("teams", () => {
    it("are managed by admins only", async () => {
      const name = `Team ${run}`;
      expect((await r.member.api.post("/teams", { name })).status).toBe(403);
      expect((await r.guest.api.post("/teams", { name })).status).toBe(403);
      const c = await r.admin.api.post("/teams", { name, user_ids: [r.member.id] });
      expect(c.status).toBe(201);
      const id = c.body.team.id;
      expect((await r.admin.api.post("/teams", { name: name.toUpperCase() })).status).toBe(409);

      expect((await r.member.api.get("/teams")).status).toBe(200);
      expect((await r.guest.api.get("/teams")).status).toBe(403);
      const listed = (await r.member.api.get("/teams")).body.teams.find((t: any) => t.id === id);
      expect(listed.members.map((m: any) => m.user_id)).toEqual([r.member.id]);

      expect((await r.member.api.post(`/teams/${id}/members`, { user_ids: [r.member2.id] })).status).toBe(403);
      expect((await r.admin.api.post(`/teams/${id}/members`, { user_ids: [r.guest.id] })).status).toBe(400);
      expect((await r.admin.api.post(`/teams/${id}/members`, { user_ids: [r.member2.id, r.member.id] })).status).toBe(200);
      expect((await r.member.api.del(`/teams/${id}/members/${r.member.id}`)).status).toBe(403);
      expect((await r.admin.api.del(`/teams/${id}/members/${r.member.id}`)).status).toBe(200);
      const after = (await r.admin.api.get("/teams")).body.teams.find((t: any) => t.id === id);
      expect(after.members.map((m: any) => m.user_id)).toEqual([r.member2.id]);

      expect((await r.member.api.patch(`/teams/${id}`, { version: c.body.team.version, name: "x" })).status).toBe(403);
      const ren = await r.admin.api.patch(`/teams/${id}`, { version: c.body.team.version, name: `${name} renamed` });
      expect(ren.status).toBe(200);
      expect((await r.admin.api.patch(`/teams/${id}`, { version: c.body.team.version, name: "stale" })).status).toBe(409);

      expect((await r.member.api.del(`/teams/${id}`)).status).toBe(403);
      expect((await r.admin.api.del(`/teams/${id}`)).status).toBe(200);
      expect((await r.admin.api.get("/teams")).body.teams.some((t: any) => t.id === id)).toBe(false);
    });
  });

  describe("workspace settings", () => {
    const settingsVersion = async () => (await admin.from("workspace_settings").select("version").eq("id", 1).single()).data!.version;

    it("only admins can read or change settings; the two-step rule is owner-only with a fresh two-step check", async () => {
      expect((await r.member.api.get("/settings")).status).toBe(403);
      expect((await r.guest.api.get("/settings")).status).toBe(403);
      const s = await r.admin.api.get("/settings");
      expect(s.status).toBe(200);
      expect(s.body.settings).not.toHaveProperty("smtp_config");
      expect((await r.member.api.patch("/settings", { version: s.body.settings.version, week_start: 0 })).status).toBe(403);
      const same = await r.admin.api.patch("/settings", { version: await settingsVersion(), week_start: s.body.settings.week_start });
      expect(same.status).toBe(200);
      expect((await r.admin.api.patch("/settings", { version: await settingsVersion(), require_mfa: true })).status).toBe(403);
      const ownerTry = await r.owner.api.patch("/settings", { version: await settingsVersion(), require_mfa: true });
      expect(ownerTry.status).toBe(403); // owner without a two-step session (aal1)
      expect((await admin.from("workspace_settings").select("require_mfa").eq("id", 1).single()).data!.require_mfa).toBe(false);
      expect((await r.admin.api.patch("/settings", { version: await settingsVersion(), date_format: "%Y" })).status).toBe(400);
    });

    it("history switch: off stops ticket history, and the switch itself is always logged", async () => {
      const p = await r.owner.api.post("/projects", { key: uniqueKey("H"), name: "History" });
      expect(p.status).toBe(201);
      const item = await r.member.api.post(`/projects/${p.body.project.key}/items`, { title: "Logged ticket" });
      expect(item.status).toBe(201);
      const itemId = item.body.item.id;
      const countFor = async () => (await admin.from("activity_log").select("id", { count: "exact", head: true }).eq("work_item_id", itemId)).count ?? 0;
      const before = await countFor();
      expect(before).toBeGreaterThan(0);

      expect((await r.member.api.patch("/settings", { version: await settingsVersion(), record_history: false })).status).toBe(403);
      const off = await r.admin.api.patch("/settings", { version: await settingsVersion(), record_history: false });
      expect(off.status).toBe(200);
      try {
        const edit = await r.member.api.patch(`/items/${itemId}`, { version: item.body.item.version, title: "Not logged" });
        expect(edit.status).toBe(200);
        expect(await countFor()).toBe(before);
        // permission changes are recorded even with history off
        const roleRows = async () => (await admin.from("activity_log").select("id", { count: "exact", head: true }).eq("entity_type", "profiles").eq("entity_id", r.guest.id)).count ?? 0;
        const roleBefore = await roleRows();
        await admin.from("profiles").update({ display_name: `Guest ${run}` }).eq("user_id", r.guest.id);
        expect(await roleRows()).toBe(roleBefore);
        await admin.from("profiles").update({ workspace_role: "member" }).eq("user_id", r.guest.id);
        await admin.from("profiles").update({ workspace_role: "guest" }).eq("user_id", r.guest.id);
        expect(await roleRows()).toBe(roleBefore + 2);
      } finally {
        const on = await r.admin.api.patch("/settings", { version: await settingsVersion(), record_history: true });
        expect(on.status).toBe(200);
      }
      const { data: switches } = await admin
        .from("activity_log")
        .select("actor_id,after,created_at")
        .eq("entity_type", "workspace_settings")
        .eq("actor_id", r.admin.id)
        .order("created_at", { ascending: false })
        .limit(2);
      expect(switches!.map((s: any) => s.after.record_history)).toEqual([true, false]);

      const edit2 = await r.member.api.patch(`/items/${itemId}`, { version: item.body.item.version + 1, title: "Logged again" });
      expect(edit2.status).toBe(200);
      expect(await countFor()).toBe(before + 1);

      // the activity screen is admin-only and readable
      const act = await r.admin.api.get(`/admin/activity?entity=workspace_settings&actor=${r.admin.id}&limit=2`);
      expect(act.status).toBe(200);
      expect(act.body.entries).toHaveLength(2);
      expect(act.body.entries[0].actor.user_id).toBe(r.admin.id);
      expect((await r.member.api.get("/admin/activity")).status).toBe(403);
      const paged = await r.admin.api.get(`/admin/activity?limit=1&before=${encodeURIComponent(act.body.entries[0].created_at)}&before_id=${act.body.entries[0].id}&entity=workspace_settings&actor=${r.admin.id}`);
      expect(paged.body.entries[0].id).toBe(act.body.entries[1].id);
    });
  });

  describe("sign-in branding", () => {
    it("shows the name and logo to signed-out visitors without exposing the file path", async () => {
      const b = await r.anon.get("/public/brand");
      expect(b.status).toBe(200);
      expect(typeof b.body.name).toBe("string");
      expect(JSON.stringify(b.body)).not.toContain("pub/");
      const logo = await r.anon.get("/public/brand/logo");
      expect([302, 404]).toContain(logo.status);
    });
  });

  describe("updates", () => {
    it("is admin-only and answers quietly when no release can be found", async () => {
      expect((await r.member.api.get("/updates")).status).toBe(403);
      expect((await r.guest.api.get("/updates")).status).toBe(403);
      expect((await r.anon.get("/updates")).status).toBe(401);
      const u = await r.admin.api.get("/updates");
      expect(u.status).toBe(200);
      expect(u.body.current).toMatch(/^\d+\.\d+\.\d+/);
      expect(typeof u.body.available).toBe("boolean");
      expect((await r.member.api.post("/updates/skip", { version: "9.9.9" })).status).toBe(403);
    });
  });

  describe("profile", () => {
    it("people change only their own profile", async () => {
      const mine = await r.member.api.get("/profile");
      expect(mine.status).toBe(200);
      expect(mine.body.profile.user_id).toBe(r.member.id);
      const upd = await r.member.api.patch("/profile", { version: mine.body.profile.version, display_name: "Member Renamed", time_zone: "Asia/Kolkata" });
      expect(upd.status).toBe(200);
      expect(upd.body.profile).toMatchObject({ user_id: r.member.id, display_name: "Member Renamed", time_zone: "Asia/Kolkata" });
      expect((await r.member.api.patch("/profile", { version: upd.body.profile.version, time_zone: "Mars/Olympus" })).status).toBe(400);
      // there is no way to aim /profile at someone else; admin routes refuse members
      const other = (await admin.from("profiles").select("display_name").eq("user_id", r.member2.id).single()).data!;
      expect(other.display_name).not.toBe("Member Renamed");
      expect((await r.member.api.patch(`/admin/people/${r.member2.id}`, { version: 1, deactivated: true })).status).toBe(403);
      expect((await r.anon.patch("/profile", { version: 1, display_name: "x" })).status).toBe(401);
    });

    it("changing the password needs the current one", async () => {
      await resetLimits();
      expect((await r.member2.api.post("/profile/password", { current: "wrong-password-0", password: "brand-new-password-1" })).status).toBe(400);
      expect((await r.member2.api.post("/profile/password", { current: r.member2.password, password: "brand-new-password-1" })).status).toBe(200);
      await resetLimits();
      expect((await makeApi().post("/auth/sign-in", { email: r.member2.email, password: "brand-new-password-1" })).status).toBe(200);
    });
  });

  afterAll(async () => {
    await resetLimits();
  });
});

/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { admin, createUser, makeApi, type TestUser } from "../helpers/users";
import { PUBLISHABLE_KEY, SUPABASE_URL } from "../helpers/env";

// Forgot password with recovery codes (WL-74): making codes, using one once,
// signing out everywhere afterwards, and never telling who has an account.
const NEW_PASSWORD = "brand-new-password-456";

async function clearLimits() {
  await admin.from("rate_limit_hits").delete().like("key", "signin:%"); // 5 sign-ins per IP per 15 minutes
  await admin.from("rate_limit_hits").delete().like("key", "recover:%");
}

describe("recovery codes", () => {
  let u: TestUser;
  let codes: string[] = [];

  beforeAll(async () => {
    await clearLimits();
    u = await createUser("member", "recover");
  });
  beforeEach(clearLimits);

  it("starts with no codes, and /me says so (the app then asks for codes)", async () => {
    const r = await u.api.get("/profile/recovery-codes");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ total: 0, remaining: 0, createdAt: null });
    expect((await u.api.get("/me")).body.user.recoveryCodesLeft).toBe(0);
  });

  it("needs the current password to make codes", async () => {
    const r = await u.api.post("/profile/recovery-codes", { password: "not-my-password" });
    expect(r.status).toBe(400);
    expect((await u.api.get("/profile/recovery-codes")).body.total).toBe(0);
  });

  it("makes 10 codes, shown once, and stores only hashes", async () => {
    const r = await u.api.post("/profile/recovery-codes", { password: u.password });
    expect(r.status).toBe(200);
    codes = r.body.codes;
    expect(codes).toHaveLength(10);
    expect((await u.api.get("/profile/recovery-codes")).body).toMatchObject({ total: 10, remaining: 10 });
    expect((await u.api.get("/me")).body.user.recoveryCodesLeft).toBe(10);
    const { data } = await admin.from("recovery_codes").select("code_hash").eq("user_id", u.id);
    expect(data).toHaveLength(10);
    for (const row of data ?? []) for (const c of codes) expect(row.code_hash).not.toContain(c.replace("-", ""));
  });

  it("keeps the table and functions away from signed-in people and visitors", async () => {
    const sb = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const anon = await sb.from("recovery_codes").select("id");
    expect(anon.data ?? []).toHaveLength(0);
    await sb.auth.signInWithPassword({ email: u.email, password: u.password });
    const mine = await sb.from("recovery_codes").select("id");
    expect(mine.data ?? []).toHaveLength(0);
    const revoke = await sb.rpc("recovery_revoke_access" as any, { p_user: u.id });
    expect(revoke.error).not.toBeNull();
    const replace = await sb.rpc("recovery_codes_replace" as any, { p_user: u.id, p_hashes: ["x"] });
    expect(replace.error).not.toBeNull();
  });

  it("gives the same answer for an unknown email and a wrong code", async () => {
    const anon = makeApi();
    const unknown = await anon.post("/auth/recover", { email: "nobody-here@test.workloop.dev", code: codes[0], password: NEW_PASSWORD });
    const wrong = await anon.post("/auth/recover", { email: u.email, code: "AAAAA-AAAAA", password: NEW_PASSWORD });
    expect(unknown.status).toBe(400);
    expect(wrong.status).toBe(400);
    expect(unknown.body).toEqual(wrong.body);
    expect((await u.api.get("/profile/recovery-codes")).body.remaining).toBe(10);
  });

  it("refuses a too-short new password without using the code", async () => {
    const r = await makeApi().post("/auth/recover", { email: u.email, code: codes[0], password: "short" });
    expect(r.status).toBe(400);
    expect((await u.api.get("/profile/recovery-codes")).body.remaining).toBe(10);
  });

  it("refuses the old password again without using the code", async () => {
    const r = await makeApi().post("/auth/recover", { email: u.email, code: codes[0], password: u.password });
    expect(r.status).toBe(400);
    expect(r.body.error.message).toMatch(/different from your old one/);
    expect((await u.api.get("/profile/recovery-codes")).body.remaining).toBe(10);
  });

  it("someone else's code doesn't work", async () => {
    const other = await createUser("member", "recover-other");
    const made = await other.api.post("/profile/recovery-codes", { password: other.password });
    expect(made.status).toBe(200);
    const r = await makeApi().post("/auth/recover", { email: u.email, code: made.body.codes[0], password: NEW_PASSWORD });
    expect(r.status).toBe(400);
    expect(r.body.error.message).toMatch(/don't match/);
    expect((await other.api.get("/profile/recovery-codes")).body.remaining).toBe(10);
  });

  it("sets a new password with a code and signs out everything else", async () => {
    const expires = new Date(Date.now() + 86400_000).toISOString();
    const pat = await admin
      .from("personal_access_tokens")
      .insert({ user_id: u.id, name: "recover test", prefix: "wl_pat_test", token_hash: `test-${u.id}`, scopes: ["read"], expires_at: expires });
    expect(pat.error).toBeNull();

    const r = await makeApi().post("/auth/recover", { email: u.email.toUpperCase(), code: codes[0]!.toLowerCase(), password: NEW_PASSWORD });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, codesLeft: 9 });

    const { data: pats } = await admin.from("personal_access_tokens").select("revoked_at").eq("user_id", u.id);
    expect(pats?.length).toBeGreaterThan(0);
    for (const p of pats ?? []) expect(p.revoked_at).not.toBeNull();

    const old = await makeApi().post("/auth/sign-in", { email: u.email, password: u.password });
    expect(old.status).toBe(401);
    const fresh = makeApi();
    expect((await fresh.post("/auth/sign-in", { email: u.email, password: NEW_PASSWORD })).status).toBe(200);
    u = { ...u, password: NEW_PASSWORD, api: fresh };

    const { data: log } = await admin.from("activity_log").select("summary").eq("entity_type", "recovery_codes").eq("entity_id", u.id);
    expect((log ?? []).map((l) => l.summary)).toEqual(expect.arrayContaining(["recovery_codes_created", "password_reset_with_recovery_code"]));
  });

  it("each code works only once", async () => {
    const r = await makeApi().post("/auth/recover", { email: u.email, code: codes[0], password: "another-password-789" });
    expect(r.status).toBe(400);
  });

  it("new codes replace the old ones", async () => {
    const r = await u.api.post("/profile/recovery-codes", { password: u.password });
    expect(r.status).toBe(200);
    const again = await makeApi().post("/auth/recover", { email: u.email, code: codes[1], password: "another-password-789" });
    expect(again.status).toBe(400);
    expect((await u.api.get("/profile/recovery-codes")).body).toMatchObject({ total: 10, remaining: 10 });
    codes = r.body.codes;
  });

  it("does not work for a turned-off account", async () => {
    await admin.from("profiles").update({ deactivated_at: new Date().toISOString() }).eq("user_id", u.id);
    try {
      const r = await makeApi().post("/auth/recover", { email: u.email, code: codes[0], password: "another-password-789" });
      expect(r.status).toBe(400);
    } finally {
      await admin.from("profiles").update({ deactivated_at: null }).eq("user_id", u.id);
    }
  });

  it("limits tries per email", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      statuses.push((await makeApi().post("/auth/recover", { email: u.email, code: "AAAAA-AAAAA", password: NEW_PASSWORD })).status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 400)).toBe(true);
    expect(statuses[5]).toBe(429);
  });
});

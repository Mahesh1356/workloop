/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { admin, createUser, makeApi, uniqueKey, type TestUser } from "../helpers/users";
import { BASE_URL, PUBLISHABLE_KEY, SUPABASE_URL } from "../helpers/env";
import { totp } from "../e2e/totp";

/** A phone app caller: bearer token, no cookies, no Origin header. */
function phone(token: () => string) {
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(`${BASE_URL}/api/v1${path}`, {
      method,
      headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(token() ? { authorization: `Bearer ${token()}` } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json: any = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = text; }
    return { status: res.status, body: json, headers: res.headers };
  };
  return {
    get: (p: string, h?: Record<string, string>) => call("GET", p, undefined, h),
    post: (p: string, b: unknown = {}, h?: Record<string, string>) => call("POST", p, b, h),
    patch: (p: string, b: unknown = {}) => call("PATCH", p, b),
    del: (p: string) => call("DELETE", p),
  };
}

const anon = makeApi();
const device = (name = "Pixel 9") => ({ name, platform: "android", appVersion: "0.1.0" });
const clearLimits = () => admin.from("rate_limit_hits").delete().or("key.like.signin:%,key.like.mfa:%,key.like.public_doc:%");

async function appSignIn(u: TestUser, name?: string) {
  await clearLimits();
  const r = await anon.post("/auth/app/sign-in", { email: u.email, password: u.password, device: device(name) });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body as { accessToken: string; refreshToken: string; expiresAt: string; mfaRequired: boolean; factorId: string | null; device: { id: string } };
}

let member: TestUser;
let other: TestUser;
const realtime: SupabaseClient[] = [];

beforeAll(async () => {
  await clearLimits();
  member = await createUser("member", "phone");
  other = await createUser("member", "phone2");
});
afterAll(async () => {
  for (const c of realtime) await c.removeAllChannels();
});

describe("server info for the app", () => {
  it("answers product, version, minimum app version and features without sign-in", async () => {
    const r = await anon.get("/public/server");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ product: "workloop", signIn: { password: true, appTokens: true, sso: [] }, features: { push: false, docContent: true } });
    expect(r.body.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(r.body.minAppVersion).toMatch(/^\d+\.\d+\.\d+$/);
    expect(typeof r.body.features.live).toBe("boolean");
    expect(r.headers.get("cache-control")).toContain("public");
  });
});

describe("app sign-in with tokens", () => {
  let t: Awaited<ReturnType<typeof appSignIn>>;
  let access = "";
  const app = phone(() => access);

  it("signs in with email and password and answers a token pair", async () => {
    t = await appSignIn(member);
    access = t.accessToken;
    expect(t.accessToken.split(".")).toHaveLength(3);
    expect(t.refreshToken.length).toBeGreaterThan(8);
    expect(Date.parse(t.expiresAt)).toBeGreaterThan(Date.now());
    expect(t.mfaRequired).toBe(false);
  });

  it("refuses wrong passwords, turned-off accounts and bad device info", async () => {
    await clearLimits();
    expect((await anon.post("/auth/app/sign-in", { email: member.email, password: "wrong-password-1", device: device() })).status).toBe(401);
    expect((await anon.post("/auth/app/sign-in", { email: member.email, password: member.password, device: { name: "", platform: "android" } })).status).toBe(400);
    expect((await anon.post("/auth/app/sign-in", { email: member.email, password: member.password, device: { name: "x", platform: "windows" } })).status).toBe(400);
  });

  it("uses /api/v1 with the bearer token: reads and writes, no cookies, no Origin", async () => {
    const me = await app.get("/me");
    expect(me.status).toBe(200);
    expect(me.body.user.user_id).toBe(member.id);
    expect(me.headers.get("set-cookie")).toBeNull();
    const key = uniqueKey("A");
    const made = await app.post("/projects", { key, name: `Phone ${key}`, visibility: "workspace", method: "kanban" });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    // A write with a foreign Origin is fine for token calls (no cookies to abuse)...
    expect((await app.post(`/projects/${key}/items`, { title: "From the phone" }, { origin: "https://evil.example" })).status).toBe(201);
    // ...but cookie calls from another site are still blocked.
    const cookieCall = await fetch(`${BASE_URL}/api/v1/projects/${key}/items`, {
      method: "POST", headers: { "content-type": "application/json", cookie: member.api.cookie, origin: "https://evil.example" }, body: JSON.stringify({ title: "x" }),
    });
    expect(cookieCall.status).toBe(403);
  });

  it("refuses garbage tokens, unknown personal access tokens and expired tokens", async () => {
    expect((await phone(() => "not-a-token").get("/me")).status).toBe(401);
    // Personal access tokens work over REST too (1.0.0), so an unknown one is simply not valid.
    const pat = await phone(() => "wl_pat_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa").get("/me");
    expect(pat.status).toBe(401);
    expect(pat.body.error.message).toMatch(/not valid/);
    const [h, , s] = t.accessToken.split(".");
    const payload = JSON.parse(Buffer.from(t.accessToken.split(".")[1]!, "base64url").toString());
    const forged = `${h}.${Buffer.from(JSON.stringify({ ...payload, exp: 1 })).toString("base64url")}.${s}`;
    expect((await phone(() => forged).get("/me")).status).toBe(401);
  });

  it("public routes ignore a stale bearer token", async () => {
    expect((await phone(() => "expired.token.here").get("/public/server")).status).toBe(200);
  });

  it("lists the phone in Profile, marks the current one, and hides secrets", async () => {
    const mine = await app.get("/profile/devices");
    expect(mine.status).toBe(200);
    const row = mine.body.devices.find((d: any) => d.id === t.device.id);
    expect(row).toMatchObject({ device_name: "Pixel 9", platform: "android", app_version: "0.1.0", current: true });
    expect(row).not.toHaveProperty("push_token");
    expect(row).not.toHaveProperty("auth_session_id");
    const web = await member.api.get("/profile/devices");
    expect(web.body.devices.find((d: any) => d.id === t.device.id).current).toBe(false);
    // Nobody else sees it.
    expect((await other.api.get("/profile/devices")).body.devices.map((d: any) => d.id)).not.toContain(t.device.id);
  });

  it("refreshes: a new pair, the old refresh token can't be reused later", async () => {
    const r1 = await anon.post("/auth/app/refresh", { refreshToken: t.refreshToken, appVersion: "0.1.1" });
    expect(r1.status, JSON.stringify(r1.body)).toBe(200);
    expect(r1.body.refreshToken).not.toBe(t.refreshToken);
    expect(r1.body.device.id).toBe(t.device.id);
    access = r1.body.accessToken;
    expect((await app.get("/me")).status).toBe(200);
    const row = (await app.get("/profile/devices")).body.devices.find((d: any) => d.id === t.device.id);
    expect(row.app_version).toBe("0.1.1");
    t = { ...t, refreshToken: r1.body.refreshToken, accessToken: r1.body.accessToken };
    expect((await anon.post("/auth/app/refresh", { refreshToken: "nonsense-token" })).status).toBe(401);
  });

  it("refuses to refresh a web (cookie) session through the app route", async () => {
    const c = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const s = await c.auth.signInWithPassword({ email: other.email, password: other.password });
    expect((await anon.post("/auth/app/refresh", { refreshToken: s.data.session!.refresh_token })).status).toBe(401);
  });

  it("removing the phone in Profile signs it out at once, and refresh stops working", async () => {
    expect((await other.api.del(`/profile/devices/${t.device.id}`)).status).toBe(404);
    expect((await member.api.del(`/profile/devices/${t.device.id}`)).status).toBe(200);
    const after = await app.get("/me");
    expect(after.status).toBe(401);
    expect(after.body.error.message).toMatch(/signed out/);
    expect((await anon.post("/auth/app/refresh", { refreshToken: t.refreshToken })).status).toBe(401);
    expect((await member.api.get("/profile/devices")).body.devices.map((d: any) => d.id)).not.toContain(t.device.id);
    // Logged in the activity history.
    const { data: log } = await admin.from("activity_log").select("action,after").eq("entity_type", "app_sessions").eq("entity_id", t.device.id).order("created_at");
    expect(log!.map((l) => l.action)).toEqual(["insert", "update"]);
    expect(log![1]!.after).toMatchObject({ reason: "removed", name: "Pixel 9" });
  });

  it("sign-out from the app removes that phone", async () => {
    const s = await appSignIn(member, "iPhone 16");
    const p = phone(() => s.accessToken);
    expect((await p.post("/auth/sign-out")).status).toBe(200);
    expect((await p.get("/me")).status).toBe(401);
    expect((await member.api.get("/profile/devices")).body.devices.map((d: any) => d.id)).not.toContain(s.device.id);
  });

  it("password change signs out other phones but keeps the one that changed it", async () => {
    const u = await createUser("member", "pw");
    const a = await appSignIn(u, "Phone A");
    const b = await appSignIn(u, "Phone B");
    await clearLimits();
    const ch = await phone(() => a.accessToken).post("/profile/password", { current: u.password, password: "a-brand-new-password-9" });
    expect(ch.status, JSON.stringify(ch.body)).toBe(200);
    expect(ch.body.phonesSignedOut).toBe(1);
    expect((await phone(() => a.accessToken).get("/me")).status).toBe(200);
    expect((await phone(() => b.accessToken).get("/me")).status).toBe(401);
  });

  it("sign out everywhere ends every phone", async () => {
    const u = await createUser("member", "everywhere");
    const a = await appSignIn(u, "Phone A");
    expect((await u.api.post("/profile/sign-out-all")).status).toBe(200);
    expect((await phone(() => a.accessToken).get("/me")).status).toBe(401);
    expect((await anon.post("/auth/app/refresh", { refreshToken: a.refreshToken })).status).toBe(401);
  });

  it("turning an account off ends its phones", async () => {
    const u = await createUser("member", "off");
    const owner = await createUser("owner", "phone-owner");
    const a = await appSignIn(u, "Phone A");
    const people = await owner.api.get("/admin/people");
    const row = people.body.people.find((p: any) => p.user_id === u.id);
    expect((await owner.api.patch(`/admin/people/${u.id}`, { version: row.version, deactivated: true })).status).toBe(200);
    expect((await phone(() => a.accessToken).get("/me")).status).toBe(401);
    const { data } = await admin.from("app_sessions").select("revoked_reason").eq("id", a.device.id).single();
    expect(data!.revoked_reason).toBe("deactivated");
    await clearLimits();
    expect((await anon.post("/auth/app/sign-in", { email: u.email, password: u.password, device: device() })).status).toBe(403);
  });
});

describe("two-step sign-in from the app", () => {
  it("signs in at aal1, then the code gives an aal2 pair", async () => {
    const u = await createUser("member", "mfa");
    // Turn on two-step sign-in for this person through the web routes.
    const start = await u.api.post("/auth/mfa");
    expect(start.status).toBe(200);
    await clearLimits();
    expect((await u.api.post("/auth/mfa/verify", { factorId: start.body.factorId, code: totp(start.body.secret) })).status).toBe(200);

    const s = await appSignIn(u);
    expect(s.mfaRequired).toBe(true);
    expect(s.factorId).toBe(start.body.factorId);
    const p1 = phone(() => s.accessToken);
    const blocked = await p1.get("/my-work");
    expect(blocked.status).toBe(401);
    expect(blocked.body.error.code).toBe("mfa_required");
    expect((await p1.get("/auth/mfa")).status).toBe(200); // the two-step routes work at aal1
    expect((await p1.post("/auth/app/mfa/verify", { code: "000000" })).status).toBe(400);
    // Wait for a fresh 30-second step so the code isn't the one just used above.
    const now = Date.now();
    const code = totp(start.body.secret, now + 30_000);
    await new Promise((r) => setTimeout(r, 30_000 - (now % 30_000) + 500));
    await clearLimits();
    const v = await p1.post("/auth/app/mfa/verify", { code });
    expect(v.status, JSON.stringify(v.body)).toBe(200);
    const p2 = phone(() => v.body.accessToken);
    expect((await p2.get("/my-work")).status).toBe(200);
    expect(v.body.device.id).toBe(s.device.id);
    const me = await p2.get("/me");
    expect(me.body.user.aal).toBe("aal2");
    // The aal2 refresh token keeps aal2.
    const r = await anon.post("/auth/app/refresh", { refreshToken: v.body.refreshToken });
    expect(r.status).toBe(200);
    expect((await phone(() => r.body.accessToken).get("/me")).body.user.aal).toBe("aal2");
  }, 90_000);

  it("the web verify route isn't the app's", async () => {
    const u = await createUser("member", "mfa2");
    expect((await u.api.post("/auth/app/mfa/verify", { code: "123456" })).status).toBe(400);
  });
});

describe("/me fixed fields and My work refresh", () => {
  it("has user.role_name and a dates block", async () => {
    const me = await member.api.get("/me");
    expect(me.status).toBe(200);
    expect(typeof me.body.user.role_name).toBe("string");
    expect(me.body.dates).toHaveProperty("week_start");
    expect(me.body.dates).toHaveProperty("date_format");
    expect(me.body.dates).toHaveProperty("time_zone");
  });

  it("My work answers an ETag and 304 when nothing changed, 200 after a change", async () => {
    const key = uniqueKey("W");
    expect((await member.api.post("/projects", { key, name: `Work ${key}`, visibility: "workspace", method: "kanban" })).status).toBe(201);
    const first = await member.api.get("/my-work");
    expect(first.status).toBe(200);
    const tag = first.headers.get("etag")!;
    expect(tag).toMatch(/^W\/"/);
    const s = await appSignIn(member, "ETag phone");
    const p = phone(() => s.accessToken);
    const same = await p.get("/my-work", { "if-none-match": tag });
    expect(same.status).toBe(304);
    expect(same.body).toBeNull();
    const made = await member.api.post(`/projects/${key}/items`, { title: "Mine", assignee_id: member.id });
    expect(made.status).toBe(201);
    const changed = await p.get("/my-work", { "if-none-match": tag });
    expect(changed.status).toBe(200);
    expect(changed.headers.get("etag")).not.toBe(tag);
    expect(changed.body.items.map((i: any) => i.title)).toContain("Mine");
    // Someone else's change elsewhere doesn't touch my tag.
    const k2 = uniqueKey("X");
    await other.api.post("/projects", { key: k2, name: `Other ${k2}`, visibility: "workspace", method: "kanban" });
    await other.api.post(`/projects/${k2}/items`, { title: "Theirs" });
    expect((await p.get("/my-work", { "if-none-match": changed.headers.get("etag")! })).status).toBe(304);
  });
});

describe("saving page text from the app", () => {
  let space = "";
  let docId = "";
  const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const FIELD = "default";
  const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64");
  const unb64 = (s: string) => new Uint8Array(Buffer.from(s, "base64"));

  beforeAll(async () => {
    const sp = await member.api.post("/spaces", { name: `Phone docs ${uniqueKey()}` });
    space = sp.body.space.id;
    const d = await member.api.post("/docs", { space_id: space, title: "Trip notes" });
    docId = d.body.doc?.id ?? d.body.id;
  });

  it("saves Tiptap JSON, bumps the version and keeps the Yjs state in step", async () => {
    const s = await appSignIn(member, "Docs phone");
    const p = phone(() => s.accessToken);
    const cur = await p.get(`/docs/${docId}`);
    expect(cur.status).toBe(200);
    const v0 = cur.body.doc.version;
    const saved = await p.post(`/docs/${docId}/content`, { content: { type: "doc", content: [para("Written on the phone")] }, version: v0, title: "Trip notes (phone)" });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.version).toBeGreaterThan(v0);
    const after = await member.api.get(`/docs/${docId}`);
    expect(after.body.doc.title).toBe("Trip notes (phone)");
    expect(JSON.stringify(after.body.doc.content)).toContain("Written on the phone");
    // The stored Yjs state holds the same text, so web editors load it.
    const y = new Y.Doc();
    Y.applyUpdate(y, unb64(after.body.ydoc_state));
    expect(y.getXmlFragment(FIELD).toString()).toContain("Written on the phone");
    expect(y.getMap("meta").get("title")).toBe("Trip notes (phone)");
  });

  it("answers 409 version_conflict with the current page when the version is stale", async () => {
    const s = await appSignIn(member, "Docs phone 2");
    const p = phone(() => s.accessToken);
    const cur = await p.get(`/docs/${docId}`);
    const stale = await p.post(`/docs/${docId}/content`, { content: { type: "doc", content: [para("old")] }, version: cur.body.doc.version - 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("version_conflict");
    expect(stale.body.error.details.current.version).toBe(cur.body.doc.version);
    expect(JSON.stringify(stale.body.error.details.current.content)).toContain("Written on the phone");
  });

  it("merges with a web editor's state: the web keeps its Yjs history and gets the new text", async () => {
    // A web editor with the page open.
    const start = await member.api.get(`/docs/${docId}`);
    const web = new Y.Doc();
    Y.applyUpdate(web, unb64(start.body.ydoc_state));
    let serverSV = Y.encodeStateVectorFromUpdate(unb64(start.body.ydoc_state));
    // The phone replaces the text.
    const s = await appSignIn(member, "Docs phone 3");
    const p = phone(() => s.accessToken);
    const saved = await p.post(`/docs/${docId}/content`, { content: { type: "doc", content: [para("Written on the phone"), para("Second line from the phone")] }, version: start.body.doc.version });
    expect(saved.status).toBe(200);
    // The web editor types and saves: the answer carries the phone's edit as "missing".
    const el = new Y.XmlElement("paragraph");
    el.insert(0, [new Y.XmlText("Typed on the web")]);
    web.getXmlFragment(FIELD).push([el]);
    const out = await member.api.post(`/docs/${docId}/save`, {
      update: b64(Y.encodeStateAsUpdate(web, serverSV)),
      state_vector: b64(Y.encodeStateVector(web)),
      content: { type: "doc", content: [para("Written on the phone"), para("Typed on the web")] },
    });
    expect(out.status).toBe(200);
    expect(out.body.merged_from_server).toBe(true);
    Y.applyUpdate(web, unb64(out.body.missing));
    serverSV = unb64(out.body.state_vector);
    const text = web.getXmlFragment(FIELD).toString();
    expect(text).toContain("Second line from the phone");
    expect(text).toContain("Typed on the web");
  });

  it("sends the edit to people who have the page open, live", async () => {
    const tok = (await member.api.post(`/docs/${docId}/live-token`)).body;
    const c = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    realtime.push(c);
    await c.realtime.setAuth(tok.token);
    const got: any[] = [];
    const ch: RealtimeChannel = c.channel(`doc:${docId}`, { config: { private: true, broadcast: { self: false } } });
    ch.on("broadcast", { event: "update" }, (m) => got.push(m.payload));
    const status = await new Promise<string>((res) => {
      const t = setTimeout(() => res("TIMED_OUT"), 10_000);
      ch.subscribe((st) => { if (st === "SUBSCRIBED" || st === "CHANNEL_ERROR") { clearTimeout(t); res(st); } });
    });
    expect(status).toBe("SUBSCRIBED");
    const s = await appSignIn(member, "Docs phone 4");
    const p = phone(() => s.accessToken);
    const cur = await p.get(`/docs/${docId}`);
    const live = new Y.Doc();
    Y.applyUpdate(live, unb64(cur.body.ydoc_state));
    const saved = await p.post(`/docs/${docId}/content`, { content: { type: "doc", content: [para("Live from the phone")] }, version: cur.body.doc.version });
    expect(saved.status).toBe(200);
    for (let i = 0; i < 50 && got.length === 0; i++) await new Promise((r) => setTimeout(r, 100));
    expect(got.length).toBeGreaterThan(0);
    Y.applyUpdate(live, unb64(got[0].u));
    expect(live.getXmlFragment(FIELD).toString()).toContain("Live from the phone");
  });

  it("refuses readers, bad content and signed-out callers", async () => {
    const cur = await member.api.get(`/docs/${docId}`);
    const body = { content: { type: "doc", content: [para("x")] }, version: cur.body.doc.version };
    expect((await anon.post(`/docs/${docId}/content`, body)).status).toBe(401);
    expect((await member.api.post(`/docs/${docId}/content`, { content: { type: "doc", content: [{ type: "notABlock" }] }, version: cur.body.doc.version })).status).toBe(400);
    const priv = await member.api.post("/spaces", { name: `Private ${uniqueKey()}`, visibility: "private" });
    await member.api.post(`/spaces/${priv.body.space.id}/members`, { user_id: other.id, role: "viewer" });
    const pd = await member.api.post("/docs", { space_id: priv.body.space.id, title: "Read only" });
    const pid = pd.body.doc?.id ?? pd.body.id;
    const v = (await other.api.get(`/docs/${pid}`)).body.doc.version;
    expect((await other.api.post(`/docs/${pid}/content`, { ...body, version: v })).status).toBe(403);
  });
});

describe("opening the web editor from the app (one-time link)", () => {
  const cookieOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]).filter((c) => !c.endsWith("=")).join("; ");
  const open = (url: string) => fetch(url, { redirect: "manual" });
  let docId = "";
  let space = "";

  beforeAll(async () => {
    const sp = await member.api.post("/spaces", { name: `Editor ${uniqueKey()}` });
    space = sp.body.space.id;
    const d = await member.api.post("/docs", { space_id: space, title: "Packing list" });
    docId = d.body.doc?.id ?? d.body.id;
  });

  it("makes a 60-second link for one editor page, only for the app's token", async () => {
    const s = await appSignIn(member, "Editor phone");
    const p = phone(() => s.accessToken);
    const r = await p.post("/auth/app/web-session", { next: `/app/docs/${docId}/edit?theme=dark` });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.url).toMatch(/\/auth\/app\/handoff\?code=[A-Za-z0-9_-]{30,}$/);
    const ttl = Date.parse(r.body.expiresAt) - Date.now();
    expect(ttl).toBeGreaterThan(50_000);
    expect(ttl).toBeLessThanOrEqual(61_000);
    // Only editor pages on this server, only pages the person can see, only from the app.
    expect((await p.post("/auth/app/web-session", { next: "https://evil.example/app/docs/x/edit" })).status).toBe(400);
    expect((await p.post("/auth/app/web-session", { next: "/settings/profile" })).status).toBe(400);
    expect((await p.post("/auth/app/web-session", { next: `//evil.example/app/docs/${docId}/edit` })).status).toBe(400);
    expect((await p.post("/auth/app/web-session", { next: "/app/docs/00000000-0000-4000-8000-000000000000/edit" })).status).toBe(404);
    expect((await member.api.post("/auth/app/web-session", { next: `/app/docs/${docId}/edit` })).status).toBe(400);
    expect((await anon.post("/auth/app/web-session", { next: `/app/docs/${docId}/edit` })).status).toBe(401);
  });

  it("the link signs the browser in once and goes to the page; a second use goes to the expired page", async () => {
    const s = await appSignIn(member, "Editor phone 2");
    const r = await phone(() => s.accessToken).post("/auth/app/web-session", { next: `/app/docs/${docId}/edit?theme=light` });
    const first = await open(r.body.url);
    expect(first.status).toBe(303);
    expect(new URL(first.headers.get("location")!).pathname + new URL(first.headers.get("location")!).search).toBe(`/app/docs/${docId}/edit?theme=light`);
    expect(first.headers.get("cache-control")).toContain("no-store");
    const web = makeApi(cookieOf(first));
    const me = await web.get("/me");
    expect(me.status).toBe(200);
    expect(me.body.user.user_id).toBe(member.id);
    expect((await web.get(`/docs/${docId}`)).status).toBe(200);
    const again = await open(r.body.url);
    expect(again.status).toBe(303);
    expect(new URL(again.headers.get("location")!).pathname).toBe("/app/expired");
    expect(again.headers.getSetCookie()).toHaveLength(0);
    // Logged like other sign-ins from the app.
    const { data: log } = await admin.from("activity_log").select("action,after").eq("entity_type", "app_sessions").eq("entity_id", s.device.id).eq("action", "handoff");
    expect(log).toHaveLength(1);
    expect(log![0]!.after).toMatchObject({ name: "Editor phone 2", doc_id: docId });
  });

  it("refuses expired and made-up codes", async () => {
    const s = await appSignIn(member, "Editor phone 3");
    const r = await phone(() => s.accessToken).post("/auth/app/web-session", { next: `/app/docs/${docId}/edit` });
    await admin.from("app_handoff_codes").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("app_session_id", s.device.id);
    const late = await open(r.body.url);
    expect(new URL(late.headers.get("location")!).pathname).toBe("/app/expired");
    const fake = await open(`${BASE_URL}/auth/app/handoff?code=${"x".repeat(43)}`);
    expect(new URL(fake.headers.get("location")!).pathname).toBe("/app/expired");
  });

  it("removing the phone ends its links and its WebView's sign-in", async () => {
    const s = await appSignIn(member, "Editor phone 4");
    const p = phone(() => s.accessToken);
    const used = await p.post("/auth/app/web-session", { next: `/app/docs/${docId}/edit` });
    const unused = await p.post("/auth/app/web-session", { next: `/app/docs/${docId}/edit` });
    const first = await open(used.body.url);
    const web = makeApi(cookieOf(first));
    expect((await web.get("/me")).status).toBe(200);
    expect((await member.api.del(`/profile/devices/${s.device.id}`)).status).toBe(200);
    expect(new URL((await open(unused.body.url)).headers.get("location")!).pathname).toBe("/app/expired");
    const { count } = await admin.from("app_web_sessions").select("auth_session_id", { head: true, count: "exact" }).eq("app_session_id", s.device.id);
    expect(count).toBe(0);
    expect((await web.get("/me")).status).toBe(401);
  });

  it("carries two-step sign-in over: an app that passed it opens a WebView that passed it too", async () => {
    const u = await createUser("member", "mfa-web");
    const start = await u.api.post("/auth/mfa");
    await clearLimits();
    expect((await u.api.post("/auth/mfa/verify", { factorId: start.body.factorId, code: totp(start.body.secret) })).status).toBe(200);
    const sp = await u.api.post("/spaces", { name: `Mfa ${uniqueKey()}` });
    const d = await u.api.post("/docs", { space_id: sp.body.space.id, title: "Secret plan" });
    const id = d.body.doc?.id ?? d.body.id;
    const s = await appSignIn(u, "Two-step phone");
    // Before the code: no link.
    expect((await phone(() => s.accessToken).post("/auth/app/web-session", { next: `/app/docs/${id}/edit` })).body.error.code).toBe("mfa_required");
    const now = Date.now();
    const code = totp(start.body.secret, now + 30_000);
    await new Promise((r) => setTimeout(r, 30_000 - (now % 30_000) + 500));
    await clearLimits();
    const v = await phone(() => s.accessToken).post("/auth/app/mfa/verify", { code });
    expect(v.status).toBe(200);
    const r = await phone(() => v.body.accessToken).post("/auth/app/web-session", { next: `/app/docs/${id}/edit` });
    expect(r.status).toBe(200);
    const web = makeApi(cookieOf(await open(r.body.url)));
    expect((await web.get(`/docs/${id}`)).status).toBe(200);
    expect((await web.get("/my-work")).status).toBe(200);
  }, 90_000);
});

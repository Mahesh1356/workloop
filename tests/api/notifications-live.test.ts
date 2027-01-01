/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { admin, createUser, makeApi, type TestUser } from "../helpers/users";
import { PUBLISHABLE_KEY, SUPABASE_URL } from "../helpers/env";

const cpu = (h: Headers) => Number(/cpu;dur=([\d.]+)/.exec(h.get("server-timing") ?? "")?.[1] ?? NaN);

async function resetSigninLimits() {
  await admin.from("rate_limit_hits").delete().like("key", "signin:%");
}

type Live = { token: string; topic: string; userId: string; supabaseUrl: string; publishableKey: string };

function rtClient(t: Live): SupabaseClient {
  return createClient(t.supabaseUrl, t.publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

function join(c: SupabaseClient, topic: string, onMsg: (p: any) => void): Promise<{ status: string; channel: RealtimeChannel; error?: string }> {
  const channel = c.channel(topic, { config: { private: true } }).on("broadcast", { event: "notification" }, (m) => onMsg(m.payload));
  return new Promise((resolve) => {
    channel.subscribe((status, err) => {
      if (status === "SUBSCRIBED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") resolve({ status, channel, error: err?.message });
    });
  });
}

async function notify(userId: string, title: string) {
  const r = await admin
    .from("notifications")
    .insert({ user_id: userId, kind: "assigned", entity_type: "work_item", entity_id: crypto.randomUUID(), title })
    .select("id")
    .single();
  if (r.error) throw r.error;
  return r.data.id as string;
}

const waitFor = async (fn: () => boolean, ms = 5000) => {
  const t0 = Date.now();
  while (!fn() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 50));
  return fn();
};

describe("live notifications (Realtime + notif token)", () => {
  let a: TestUser;
  let b: TestUser;
  let liveA: Live;
  const clients: SupabaseClient[] = [];
  const created: string[] = [];

  beforeAll(async () => {
    await resetSigninLimits();
    [a, b] = await Promise.all([createUser("member", "livea"), createUser("member", "liveb")]);
    const r = await a.api.post("/notifications/live-token");
    expect(r.status).toBe(200);
    liveA = r.body;
  });

  afterAll(async () => {
    for (const c of clients) await c.realtime.disconnect();
    if (created.length) await admin.from("notifications").delete().in("id", created);
  });

  it("issues a 10-minute notif token for the caller only", async () => {
    expect(liveA.topic).toBe(`user:${a.id}`);
    expect(liveA.userId).toBe(a.id);
    const claims = JSON.parse(Buffer.from(liveA.token.split(".")[1]!, "base64url").toString());
    expect(claims).toMatchObject({ sub: a.id, wl_kind: "notif", role: "authenticated", aud: "authenticated" });
    expect(claims.exp - claims.iat).toBe(600);
    const r = await a.api.post("/notifications/live-token");
    console.log(`[cpu] live-token ${cpu(r.headers)} ms`);
    expect(cpu(r.headers)).toBeLessThan(50);
  });

  it("signed out cannot get a live token", async () => {
    const r = await makeApi().post("/notifications/live-token");
    expect(r.status).toBe(401);
  });

  it("receives the caller's own notification broadcast", async () => {
    const c = rtClient(liveA);
    clients.push(c);
    await c.realtime.setAuth(liveA.token);
    const got: any[] = [];
    const j = await join(c, liveA.topic, (p) => got.push(p));
    expect(j.status).toBe("SUBSCRIBED");
    const id = await notify(a.id, "Live probe for A");
    created.push(id);
    expect(await waitFor(() => got.some((p) => p.id === id))).toBe(true);
    const p = got.find((x) => x.id === id);
    expect(p).toMatchObject({ kind: "assigned", title: "Live probe for A", entity_type: "work_item" });
    // a notification for B never reaches A's channel
    const idB = await notify(b.id, "Live probe for B");
    created.push(idB);
    await new Promise((r) => setTimeout(r, 800));
    expect(got.some((x) => x.id === idB)).toBe(false);
  });

  it("cannot join another person's topic", async () => {
    const c = rtClient(liveA);
    clients.push(c);
    await c.realtime.setAuth(liveA.token);
    const got: any[] = [];
    const j = await join(c, `user:${b.id}`, (p) => got.push(p));
    expect(j.status).toBe("CHANNEL_ERROR");
    expect(j.error ?? "").toMatch(/permission|unauthori/i);
    const idB = await notify(b.id, "Should not be seen");
    created.push(idB);
    await new Promise((r) => setTimeout(r, 800));
    expect(got).toHaveLength(0);
  });

  it("a plain session token cannot join a notification topic either", async () => {
    const sb = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    clients.push(sb);
    const s = await sb.auth.signInWithPassword({ email: a.email, password: a.password });
    expect(s.error).toBeNull();
    await sb.realtime.setAuth(s.data.session!.access_token);
    const j = await join(sb, `user:${a.id}`, () => {});
    expect(j.status).toBe("CHANNEL_ERROR");
  });

  it("the notif token cannot read tables through PostgREST", async () => {
    const id = await notify(a.id, "Table probe");
    created.push(id);
    const db = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${liveA.token}` } },
    });
    const n = await db.from("notifications").select("id").eq("user_id", a.id);
    expect(n.error).toBeNull();
    expect(n.data).toEqual([]);
    const p = await db.from("profiles").select("user_id").limit(5);
    expect(p.data ?? []).toEqual([]);
    const subs = await db.from("push_subscriptions").select("id");
    expect(subs.data ?? []).toEqual([]);
    const rpc = await db.rpc("set_notification_prefs", { p: { sounds: false } });
    expect(rpc.error).not.toBeNull();
    const reg = await db.rpc("register_push_subscription", { p_endpoint: "https://push.invalid/x", p_p256dh: "k".repeat(20), p_auth: "a".repeat(10), p_user_agent: "t" });
    expect(reg.error).not.toBeNull();
  });
});

describe("notification preferences API", () => {
  let u: TestUser;
  beforeAll(async () => {
    await resetSigninLimits();
    u = await createUser("member", "prefs");
  });

  it("defaults to everything on, saves partial changes, rejects unknown kinds", async () => {
    const g = await u.api.get("/notifications/prefs");
    expect(g.status).toBe(200);
    expect(g.body.prefs).toEqual({ sounds: true, kinds: { assigned: true, mentioned: true, commented: true, watched_changed: true, due_soon: true, approval: true, automation: true }, email: true, emailKinds: { assigned: true, mentioned: true, commented: true, watched_changed: true, due_soon: true, approval: true, automation: true }, weekly: true, dueReminder: { on: false, days: 1 } });
    const p = await u.api.patch("/notifications/prefs", { sounds: false, kinds: { commented: false } });
    expect(p.status).toBe(200);
    expect(p.body.prefs).toEqual({ sounds: false, kinds: { assigned: true, mentioned: true, commented: false, watched_changed: true, due_soon: true, approval: true, automation: true }, email: true, emailKinds: { assigned: true, mentioned: true, commented: true, watched_changed: true, due_soon: true, approval: true, automation: true }, weekly: true, dueReminder: { on: false, days: 1 } });
    const p2 = await u.api.patch("/notifications/prefs", { kinds: { mentioned: false } });
    expect(p2.body.prefs.kinds).toMatchObject({ commented: false, mentioned: false, assigned: true });
    expect(p2.body.prefs.sounds).toBe(false);
    const dr = await u.api.patch("/notifications/prefs", { due_reminder: { on: true, days: 3 } });
    expect(dr.body.prefs.dueReminder).toEqual({ on: true, days: 3 });
    expect((await u.api.patch("/notifications/prefs", { due_reminder: { days: 40 } })).status).toBe(400);
    expect((await u.api.patch("/notifications/prefs", { kinds: { bogus: true } })).status).toBe(400);
    expect((await u.api.patch("/notifications/prefs", {})).status).toBe(400);
    const live = await u.api.post("/notifications/live-token");
    expect(live.body.prefs.sounds).toBe(false);
  });

  it("signed out gets 401", async () => {
    expect((await makeApi().get("/notifications/prefs")).status).toBe(401);
    expect((await makeApi().patch("/notifications/prefs", { sounds: true })).status).toBe(401);
  });
});

describe("push subscriptions API", () => {
  let a: TestUser;
  let b: TestUser;
  let subB: string;
  beforeAll(async () => {
    await resetSigninLimits();
    [a, b] = await Promise.all([createUser("member", "pusha"), createUser("guest", "pushb")]);
    const rows = await admin
      .from("push_subscriptions")
      .insert([
        { user_id: a.id, endpoint: `https://push.invalid/a-${a.id}`, p256dh: "p".repeat(40), auth: "a".repeat(16) },
        { user_id: b.id, endpoint: `https://push.invalid/b-${b.id}`, p256dh: "p".repeat(40), auth: "a".repeat(16) },
      ])
      .select("id,user_id");
    if (rows.error) throw rows.error;
    subB = rows.data.find((r) => r.user_id === b.id)!.id;
  });
  afterAll(async () => {
    await admin.from("push_subscriptions").delete().in("user_id", [a.id, b.id]);
  });

  it("lists only my own browsers, and push works without VAPID settings (keys come from WORKLOOP_SECRET)", async () => {
    const r = await a.api.get("/push/subscriptions");
    expect(r.status).toBe(200);
    expect(r.body.subscriptions.map((s: any) => s.endpoint)).toEqual([`https://push.invalid/a-${a.id}`]);
    expect(r.body.configured).toBe(true);
    // A P-256 public key, base64url: the same for every request on this server.
    expect(r.body.publicKey).toMatch(/^[A-Za-z0-9_-]{80,90}$/);
    expect((await b.api.get("/push/subscriptions")).body.publicKey).toBe(r.body.publicKey);
  });

  it("cannot delete someone else's browser", async () => {
    const r = await a.api.del("/push/subscriptions", { id: subB });
    expect(r.status).toBe(200);
    expect(r.body.removed).toBe(0);
    const still = await admin.from("push_subscriptions").select("id").eq("id", subB);
    expect(still.data).toHaveLength(1);
    const r2 = await a.api.del("/push/subscriptions", { endpoint: `https://push.invalid/b-${b.id}` });
    expect(r2.body.removed).toBe(0);
  });

  it("removes my own browser by endpoint", async () => {
    const r = await b.api.del("/push/subscriptions", { endpoint: `https://push.invalid/b-${b.id}` });
    expect(r.status).toBe(200);
    expect(r.body.removed).toBe(1);
  });

  it("subscribe validates input and saves a browser", async () => {
    expect((await a.api.post("/push/subscriptions", { endpoint: "http://insecure.example/x", keys: { p256dh: "p".repeat(40), auth: "a".repeat(16) } })).status).toBe(400);
    expect((await a.api.post("/push/subscriptions", { endpoint: "https://push.invalid/z" })).status).toBe(400);
    const endpoint = `https://push.invalid/new-${a.id}`;
    const r = await a.api.post("/push/subscriptions", { endpoint, keys: { p256dh: "p".repeat(40), auth: "a".repeat(16) } });
    expect(r.status).toBe(201);
    expect((await a.api.get("/push/subscriptions")).body.subscriptions.map((s: any) => s.endpoint)).toContain(endpoint);
    expect((await a.api.del("/push/subscriptions", { endpoint })).body.removed).toBe(1);
  });

  it("register RPC: own rows only, and a re-used browser moves to the new person", async () => {
    const sb = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const s = await sb.auth.signInWithPassword({ email: b.email, password: b.password });
    expect(s.error).toBeNull();
    // direct insert for someone else is refused by RLS
    const bad = await sb.from("push_subscriptions").insert({ user_id: a.id, endpoint: "https://push.invalid/forged", p256dh: "p".repeat(40), auth: "a".repeat(16) });
    expect(bad.error).not.toBeNull();
    // the same browser (endpoint) registered by A before now belongs to B
    const id = await sb.rpc("register_push_subscription", { p_endpoint: `https://push.invalid/a-${a.id}`, p_p256dh: "q".repeat(40), p_auth: "b".repeat(16), p_user_agent: "test" });
    expect(id.error).toBeNull();
    const row = await admin.from("push_subscriptions").select("user_id").eq("endpoint", `https://push.invalid/a-${a.id}`).single();
    expect(row.data!.user_id).toBe(b.id);
    const mine = await a.api.get("/push/subscriptions");
    expect(mine.body.subscriptions).toHaveLength(0);
  });

  it("signed out gets 401", async () => {
    const anon = makeApi();
    expect((await anon.get("/push/subscriptions")).status).toBe(401);
    expect((await anon.post("/push/subscriptions", { endpoint: "https://push.invalid/x", keys: { p256dh: "p".repeat(40), auth: "a".repeat(16) } })).status).toBe(401);
    expect((await anon.del("/push/subscriptions", { id: subB })).status).toBe(401);
    expect((await anon.post("/push/test")).status).toBe(401);
  });
});

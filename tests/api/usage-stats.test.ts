/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { admin, createRoleSet, uniqueKey, type TestUser } from "../helpers/users";
import { BASE_URL, PUBLISHABLE_KEY, SUPABASE_URL } from "../helpers/env";

// Anonymous usage statistics (WL-55): who may see and change the switch, what the browser
// may report, that the tables stay private, and that tickets remember who created them.
type Roles = Awaited<ReturnType<typeof createRoleSet>>;

const today = () => new Date().toISOString().slice(0, 10);

async function setEnabled(on: boolean) {
  const { error } = await admin.from("workspace_settings").update({ usage_stats_enabled: on }).eq("id", 1);
  expect(error).toBeNull();
}

async function signedIn(u: TestUser) {
  const sb = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const s = await sb.auth.signInWithPassword({ email: u.email, password: u.password });
  if (s.error) throw s.error;
  return sb;
}

describe("usage statistics", () => {
  let r: Roles;
  let wasEnabled = true;

  beforeAll(async () => {
    await admin.from("rate_limit_hits").delete().like("key", "signin:%"); // 5 sign-ins per IP per 15 minutes
    r = await createRoleSet();
    const { data } = await admin.from("workspace_settings").select("usage_stats_enabled").eq("id", 1).single();
    wasEnabled = data?.usage_stats_enabled ?? true;
    await setEnabled(true);
  });

  afterAll(async () => {
    await setEnabled(wasEnabled);
  });

  describe("Settings → Privacy (GET /settings/usage-stats)", () => {
    it("owners and admins see the switch and the report preview", async () => {
      for (const u of [r.owner, r.admin]) {
        const res = await u.api.get("/settings/usage-stats");
        expect(res.status, u.role).toBe(200);
        expect(res.body.enabled).toBe(true);
        expect(res.body).toHaveProperty("lastSent");
      }
    });

    it("members, guests and signed-out callers are refused", async () => {
      expect((await r.member.api.get("/settings/usage-stats")).status).toBe(403);
      expect((await r.guest.api.get("/settings/usage-stats")).status).toBe(403);
      expect((await r.anon.get("/settings/usage-stats")).status).toBe(401);
    });

    it("the preview holds no emails, names or ids of people", async () => {
      const res = await r.owner.api.get("/settings/usage-stats");
      expect(res.status).toBe(200);
      if (!res.body.preview) return; // no WORKLOOP_SECRET on this server: nothing would be sent
      const text = JSON.stringify(res.body.preview);
      for (const u of [r.owner, r.admin, r.member, r.guest]) {
        expect(text).not.toContain(u.email);
        expect(text).not.toContain(u.id);
      }
      expect(text).not.toMatch(/[^\s"@]+@[^\s"@]+\.[a-z]{2,}/i);
      expect(res.body.preview.schema).toBe(1);
      expect(res.body.preview.installation_id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    });
  });

  describe("turning it off and on (PATCH /settings/usage-stats)", () => {
    it("only owners and admins may change it", async () => {
      expect((await r.member.api.patch("/settings/usage-stats", { enabled: false })).status).toBe(403);
      expect((await r.guest.api.patch("/settings/usage-stats", { enabled: false })).status).toBe(403);
      expect((await r.anon.patch("/settings/usage-stats", { enabled: false })).status).toBe(401);
      expect((await r.admin.api.patch("/settings/usage-stats", { enabled: "no" })).status).toBe(400);
    });

    it("off deletes every waiting count and stops counting; on starts again", async () => {
      await admin.rpc("usage_track", { p_events: [{ source: "web", event: "page_viewed", detail: "board", count: 3 }], p_active: [] });
      expect((await admin.from("usage_counters").select("count").eq("event", "page_viewed")).data?.length).toBeGreaterThan(0);

      const off = await r.admin.api.patch("/settings/usage-stats", { enabled: false });
      expect(off.status).toBe(200);
      expect(off.body.enabled).toBe(false);
      expect((await admin.from("usage_counters").select("day")).data).toEqual([]);
      expect((await admin.from("usage_active_users").select("user_id")).data).toEqual([]);
      expect((await r.member.api.get("/me")).body.workspace.usage_stats_enabled).toBe(false);

      // While off, the database ignores counts.
      await admin.rpc("usage_track", {
        p_events: [{ source: "web", event: "page_viewed", detail: "board", count: 1 }],
        p_active: [{ user_id: r.member.id, source: "web" }],
      });
      expect((await admin.from("usage_counters").select("day")).data).toEqual([]);
      expect((await admin.from("usage_active_users").select("user_id")).data).toEqual([]);

      const on = await r.owner.api.patch("/settings/usage-stats", { enabled: true });
      expect(on.status).toBe(200);
      expect(on.body.enabled).toBe(true);
      expect((await r.member.api.get("/me")).body.workspace.usage_stats_enabled).toBe(true);
    });
  });

  describe("counts from the apps (POST /usage)", () => {
    it("signed-in people may report events from the fixed list", async () => {
      const res = await r.member.api.post("/usage", {
        events: [
          { event: "page_viewed", detail: "board" },
          { event: "active_minutes_5", detail: "board", count: 2 },
        ],
      });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true });
    });

    it("refuses unknown events, bad counts, long details, too many entries and signed-out callers", async () => {
      expect((await r.member.api.post("/usage", { events: [{ event: "made_up_event" }] })).status).toBe(400);
      expect((await r.member.api.post("/usage", { events: [{ event: "page_viewed", count: 0 }] })).status).toBe(400);
      expect((await r.member.api.post("/usage", { events: [{ event: "page_viewed", count: 501 }] })).status).toBe(400);
      expect((await r.member.api.post("/usage", { events: [{ event: "page_viewed", detail: "x".repeat(41) }] })).status).toBe(400);
      expect((await r.member.api.post("/usage", { events: [] })).status).toBe(400);
      expect((await r.member.api.post("/usage", { events: Array.from({ length: 101 }, () => ({ event: "page_viewed" })) })).status).toBe(400);
      expect((await r.anon.post("/usage", { events: [{ event: "page_viewed" }] })).status).toBe(401);
    });
  });

  describe("the tables and functions stay private", () => {
    it("signed-in people can't read the counters or call the functions", async () => {
      const sb = await signedIn(r.owner);
      const counters = await sb.from("usage_counters").select("day");
      expect(counters.data ?? []).toEqual([]);
      const active = await sb.from("usage_active_users").select("user_id");
      expect(active.data ?? []).toEqual([]);
      for (const [fn, args] of [
        ["usage_track", { p_events: [], p_active: [] }],
        ["usage_snapshot", { p_day: today() }],
        ["usage_active_counts", { p_day: today() }],
        ["usage_clear", {}],
      ] as const) {
        const res = await sb.rpc(fn, args as any);
        expect(res.error, fn).not.toBeNull();
      }
    });

    it("the signing key never reaches the app", async () => {
      const me = await r.owner.api.get("/me");
      expect(me.status).toBe(200);
      expect(me.body.workspace).not.toHaveProperty("usage_stats_key");
      expect(me.body.workspace).not.toHaveProperty("smtp_config");
      const settings = await r.owner.api.get("/settings/usage-stats");
      expect(JSON.stringify(settings.body)).not.toContain("usage_stats_key");
    });
  });

  describe("the database functions", () => {
    it("usage_track adds counts and marks people active once a day", async () => {
      await admin.rpc("usage_clear", {});
      const ev = { source: "ai", event: "ticket_created", detail: "", count: 2 };
      expect((await admin.rpc("usage_track", { p_events: [ev, ev], p_active: [{ user_id: r.member.id, source: "ai" }] })).error).toBeNull();
      expect((await admin.rpc("usage_track", { p_events: [ev], p_active: [{ user_id: r.member.id, source: "ai" }] })).error).toBeNull();
      const row = await admin.from("usage_counters").select("count").eq("day", today()).eq("source", "ai").eq("event", "ticket_created").single();
      expect(Number(row.data?.count)).toBe(6);

      const counts = await admin.rpc("usage_active_counts", { p_day: today() });
      const ai = (counts.data as any[]).find((c) => c.source === "ai");
      expect(Number(ai.d1)).toBeGreaterThanOrEqual(1);
      expect(Number(ai.d30)).toBeGreaterThanOrEqual(Number(ai.d1));
    });

    it("usage_track ignores people that don't exist", async () => {
      const res = await admin.rpc("usage_track", { p_events: [], p_active: [{ user_id: "00000000-0000-4000-8000-000000000000", source: "web" }] });
      expect(res.error).toBeNull();
      const row = await admin.from("usage_active_users").select("user_id").eq("user_id", "00000000-0000-4000-8000-000000000000");
      expect(row.data).toEqual([]);
    });

    it("usage_snapshot gives plain numbers only", async () => {
      const res = await admin.rpc("usage_snapshot", { p_day: today() });
      expect(res.error).toBeNull();
      const snap = res.data as any;
      expect(typeof snap.members).toBe("number");
      expect(Array.isArray(snap.active)).toBe(true);
      expect(JSON.stringify(snap)).not.toContain(r.owner.email);
    });

    it("usage_clear(p_before) keeps today's counts", async () => {
      await admin.rpc("usage_track", { p_events: [{ source: "web", event: "page_viewed", detail: "list", count: 1 }], p_active: [] });
      await admin.rpc("usage_clear", { p_before: today() });
      const rows = await admin.from("usage_counters").select("day").eq("day", today());
      expect(rows.data?.length).toBeGreaterThan(0);
    });
  });

  describe("who created a ticket (work_items.created_via)", () => {
    let project: { key: string };

    beforeAll(async () => {
      const key = uniqueKey("U");
      const res = await r.owner.api.post("/projects", { key, name: `Usage ${key}`, visibility: "workspace", method: "kanban" });
      expect([200, 201]).toContain(res.status);
      project = { key };
    });

    const createdVia = async (id: string) => (await admin.from("work_items").select("created_via").eq("id", id).single()).data?.created_via;

    it("is web for the browser", async () => {
      const res = await r.owner.api.post(`/projects/${project.key}/items`, { title: "From the web" });
      expect(res.status).toBe(201);
      expect(await createdVia(res.body.item.id)).toBe("web");
    });

    it("is mobile for the phone app", async () => {
      const res = await fetch(`${BASE_URL}/api/v1/projects/${project.key}/items`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: r.owner.api.cookie, "user-agent": "WorkloopMobile/0.1.0" },
        body: JSON.stringify({ title: "From the phone" }),
      });
      expect(res.status).toBe(201);
      const body = (await res.json()) as any;
      expect(await createdVia(body.item.id)).toBe("mobile");
    });

    it("can't be chosen by the caller", async () => {
      const res = await r.owner.api.post(`/projects/${project.key}/items`, { title: "Pretending", created_via: "ai" });
      expect([201, 400]).toContain(res.status);
      if (res.status === 201) expect(await createdVia(res.body.item.id)).toBe("web");
    });

    it("refuses values outside the fixed list", async () => {
      const row = await admin.from("work_items").select("id").eq("title", "From the web").limit(1).single();
      const res = await admin
        .from("work_items")
        .update({ created_via: "robot" } as any)
        .eq("id", row.data!.id);
      expect(res.error).not.toBeNull();
    });
  });

  describe("/me", () => {
    it("always has the workspace, with the statistics switch", async () => {
      for (const u of [r.owner, r.member, r.guest]) {
        const res = await u.api.get("/me");
        expect(res.status, u.role).toBe(200);
        expect(typeof res.body.workspace.name).toBe("string");
        expect(typeof res.body.workspace.usage_stats_enabled).toBe("boolean");
      }
    });
  });
});

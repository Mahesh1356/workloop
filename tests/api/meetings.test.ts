/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { admin, makeApi, type TestUser } from "../helpers/users";
import { user } from "./integrations-fixtures";

type Call = { method: string; path: string; body: string };
type Answer = { status?: number; json?: unknown };

/** A fake Google or Microsoft on a fixed port (the app reads WORKLOOP_TEST_GOOGLE_API / _MICROSOFT_API). */
function fake(port: number, answer: (c: Call) => Answer) {
  const calls: Call[] = [];
  const server: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const c = { method: req.method ?? "", path: req.url ?? "", body };
      calls.push(c);
      const a = answer(c);
      res.writeHead(a.status ?? 200, { "content-type": "application/json" }).end(JSON.stringify(a.json ?? {}));
    });
  });
  return {
    calls,
    start: () => new Promise<void>((ok) => server.listen(port, "127.0.0.1", () => ok())),
    stop: () => new Promise<void>((ok) => server.close(() => ok())),
  };
}

const idToken = (email: string) => `x.${Buffer.from(JSON.stringify({ email })).toString("base64url")}.x`;

/** WL-57, WL-58: connecting an account, scheduling, who sees what, notifications and cancelling. */
describe("meetings", () => {
  let owner: TestUser, ana: TestUser, ben: TestUser, cleo: TestUser, guest: TestUser;
  let linkReady = 0;
  const google = fake(4560, (c) => {
    if (c.path === "/token") {
      return {
        json: {
          access_token: "g-access",
          refresh_token: "g-refresh",
          expires_in: 3600,
          scope: "openid https://www.googleapis.com/auth/calendar.events.owned",
          id_token: idToken("ana@gmail.test"),
        },
      };
    }
    if (c.path.startsWith("/calendars/primary/events") && c.method === "POST") return { json: { id: JSON.parse(c.body).id } };
    if (c.path.startsWith("/calendars/primary/events/") && c.method === "GET") {
      const id = c.path.split("/").pop()!;
      return { json: ++linkReady > 1 ? { id, hangoutLink: "https://meet.google.com/abc-defg-hij" } : { id } };
    }
    return {};
  });
  let teams = true;
  const microsoft = fake(4561, (c) => {
    if (c.path === "/token") return { json: { access_token: "m-access", refresh_token: "m-refresh", expires_in: 3600, id_token: idToken("ben@work.test") } };
    if (c.path.startsWith("/me/calendar?")) return { json: { allowedOnlineMeetingProviders: teams ? ["teamsForBusiness"] : [] } };
    if (c.path === "/me/events") return { json: { id: "AAMk/ms=1", onlineMeeting: { joinUrl: "https://teams.microsoft.com/l/meetup-join/1" } } };
    return { status: 202 };
  });

  const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
  const meeting = (o: Record<string, unknown> = {}) => ({
    id: randomUUID(),
    title: "Design review",
    description: "Bring sketches",
    starts_at: at(2),
    ends_at: at(3),
    provider: "google",
    attendee_ids: [ben.id],
    ...o,
  });
  const setUp = async (provider: string, client_id: string) => {
    const apps = (await owner.api.get("/admin/calendar-apps")).body.apps;
    const version = apps.find((a: any) => a.provider === provider).version;
    const r = await owner.api.patch(`/admin/calendar-apps/${provider}`, { version, client_id, client_secret: "very-secret", enabled: true });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body;
  };
  const connect = async (u: TestUser, provider: string) => {
    const go = await u.api.get(`/calendar/connect/${provider}`);
    expect(go.status).toBe(302);
    const to = new URL(go.headers.get("location")!);
    const back = await u.api.get(`/calendar/callback/${provider}?code=abc&state=${to.searchParams.get("state")}`);
    expect(back.status).toBe(302);
    return { to, back: new URL(back.headers.get("location")!) };
  };
  const notices = async (id: string, about: string) =>
    (await admin.from("notifications").select("kind,changes,title").eq("user_id", id).eq("entity_id", about).order("created_at")).data ?? [];

  beforeAll(async () => {
    [owner, ana, ben, cleo, guest] = await Promise.all([
      user("owner", "mowner"),
      user("member", "mana"),
      user("member", "mben"),
      user("member", "mcleo"),
      user("guest", "mguest"),
    ]);
    await Promise.all([google.start(), microsoft.start()]);
  });
  afterAll(async () => {
    await admin.from("calendar_apps").delete().in("provider", ["google", "microsoft", "zoom"]);
    await admin.from("calendar_sync").delete().in("user_id", [ana.id, ben.id, cleo.id]);
    await Promise.all([google.stop(), microsoft.stop()]);
  });

  it("only people who manage settings set the apps up, and the secret never comes back", async () => {
    for (const u of [ana, guest]) {
      expect((await u.api.get("/admin/calendar-apps")).status).toBe(403);
      expect((await u.api.patch("/admin/calendar-apps/google", { version: 0, enabled: true })).status).toBe(403);
    }
    expect((await owner.api.patch("/admin/calendar-apps/google", { version: 0, enabled: true })).status).toBe(400);
    expect((await owner.api.patch("/admin/calendar-apps/google", { version: 0, client_id: "nonsense" })).status).toBe(400);
    const g = await setUp("google", "123.apps.googleusercontent.com");
    await setUp("microsoft", "0f0f0f0f-0000-4000-8000-000000000000");
    expect(JSON.stringify(g)).not.toContain("very-secret");
    expect(g.apps[0]).toMatchObject({ provider: "google", enabled: true, has_secret: true });
    expect(g.apps[0].redirect_uri).toMatch(/\/api\/v1\/calendar\/callback\/google$/);
    expect((await owner.api.patch("/admin/calendar-apps/google", { version: 0, enabled: false })).status).toBe(409);
  });

  it("guests and signed-out people can't use the calendar", async () => {
    for (const p of ["/calendar", `/meetings?from=${at(0)}&to=${at(5)}`, "/calendar/connect/google"]) {
      expect((await guest.api.get(p)).status).toBe(403);
      expect((await makeApi().get(p)).status).toBe(401);
    }
    expect((await guest.api.post("/meetings", meeting())).status).toBe(403);
  });

  it("connecting needs the matching state from the same browser", async () => {
    expect((await ana.api.post("/meetings", meeting())).body.error.details.reconnect).toBe(true);
    await ana.api.get("/calendar/connect/google");
    const forged = await ana.api.get("/calendar/callback/google?code=abc&state=forged");
    expect(forged.headers.get("location")).toContain("connect_error=");
    const { to, back } = await connect(ana, "google");
    expect(to.origin + to.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(to.searchParams.get("scope")).toBe(
      "openid email https://www.googleapis.com/auth/calendar.events.owned https://www.googleapis.com/auth/calendar.events.readonly",
    );
    expect(to.searchParams.get("code_challenge_method")).toBe("S256");
    expect(back.search).toBe("?connected=google");
    const state = (await ana.api.get("/calendar")).body;
    // An older Google permission (no calendar reading): connected for meetings, but not shown on the Calendar.
    expect(state.providers[0]).toMatchObject({
      provider: "google",
      available: true,
      connected: { email: "ana@gmail.test", expired: false, can_read: false },
      calendar: null,
    });
    expect(JSON.stringify(state)).not.toContain("g-refresh");
    const saved = (await admin.from("calendar_connections").select("sealed").eq("user_id", ana.id).single()).data!;
    expect(saved.sealed).not.toContain("g-refresh");
  });

  it("schedules once, notifies who's invited, and shows the link only to people in it", async () => {
    const b = meeting();
    const r = await ana.api.post("/meetings", b);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.meeting).toMatchObject({ id: b.id, organizer_id: ana.id, attendee_ids: [ben.id], join_url: "https://meet.google.com/abc-defg-hij" });
    const sent = google.calls.filter((c) => c.method === "POST" && c.path.startsWith("/calendars"));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.path).toContain("conferenceDataVersion=1");
    expect(JSON.parse(sent[0]!.body).attendees).toEqual([expect.objectContaining({ email: ben.email })]);

    expect((await ana.api.post("/meetings", b)).status).toBe(200);
    expect(google.calls.filter((c) => c.method === "POST" && c.path.startsWith("/calendars"))).toHaveLength(1);
    const told = await notices(ben.id, b.id);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ kind: "meeting", changes: ["invited"] });
    expect(told[0]!.title).toMatch(/^Design review · /);
    expect(await notices(ana.id, b.id)).toHaveLength(0);

    const list = async (u: TestUser) => (await u.api.get(`/meetings?from=${at(0)}&to=${at(24)}`)).body.meetings.find((m: any) => m.id === b.id);
    expect(await list(ben)).toMatchObject({ in_it: true, join_url: "https://meet.google.com/abc-defg-hij", description: "Bring sketches" });
    // Cleo isn't in it: she sees that it's on and who is in it, not its title.
    expect(await list(cleo)).toMatchObject({ title: null, attendee_ids: [ben.id], in_it: false, join_url: null, description: null });

    // Only the organizer cancels; everyone invited hears about it.
    for (const u of [ben, cleo]) expect((await u.api.del(`/meetings/${b.id}`)).status).toBe(403);
    expect((await ana.api.del(`/meetings/${b.id}`)).body).toEqual({ ok: true, provider_cancelled: true });
    expect(google.calls.some((c) => c.method === "DELETE" && c.path.includes(b.id.replaceAll("-", "")))).toBe(true);
    expect((await notices(ben.id, b.id)).map((n) => n.changes)).toEqual([["invited"], ["cancelled"]]);
    expect(await list(cleo)).toBeUndefined();
    expect((await ben.api.get(`/meetings/${b.id}`)).body.meeting.cancelled_at).toBeTruthy();
  });

  it("the same request sent twice at once makes one meeting and never cancels it", async () => {
    const b = meeting();
    const [r1, r2] = await Promise.all([ana.api.post("/meetings", b), ana.api.post("/meetings", b)]);
    // One made it (201); the other made it too or found it saved (200). Neither fails.
    for (const r of [r1, r2]) expect([200, 201], JSON.stringify(r.body)).toContain(r.status);
    expect([r1.status, r2.status]).toContain(201);
    for (const r of [r1, r2]) expect(r.body.meeting).toMatchObject({ id: b.id, organizer_id: ana.id });
    expect(google.calls.some((c) => c.method === "DELETE" && c.path.includes(b.id.replaceAll("-", "")))).toBe(false);
    expect((await admin.from("meetings").select("id,cancelled_at").eq("id", b.id)).data).toEqual([{ id: b.id, cancelled_at: null }]);
    expect(await notices(ben.id, b.id)).toHaveLength(1);
  });

  it("refuses bad times and people before asking the provider", async () => {
    const before = google.calls.length;
    for (const o of [
      { starts_at: at(-2), ends_at: at(-1) },
      { starts_at: at(3), ends_at: at(2) },
      { attendee_ids: [] },
      { attendee_ids: [ana.id] },
      { attendee_ids: [guest.id] },
      { title: " " },
    ]) {
      expect((await ana.api.post("/meetings", meeting(o))).status, JSON.stringify(o)).toBe(400);
    }
    expect(google.calls.length).toBe(before);
  });

  it("makes Teams meetings, and refuses Microsoft accounts without Teams", async () => {
    teams = false;
    expect((await connect(cleo, "microsoft")).back.searchParams.get("connect_error")).toContain("can't make Teams meetings");
    expect((await cleo.api.get("/calendar")).body.providers[1].connected).toBeNull();
    teams = true;
    expect((await connect(ben, "microsoft")).back.search).toBe("?connected=microsoft");
    const b = meeting({ provider: "microsoft", attendee_ids: [ana.id, cleo.id] });
    const r = await ben.api.post("/meetings", b);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.meeting.join_url).toBe("https://teams.microsoft.com/l/meetup-join/1");
    expect(JSON.parse(microsoft.calls.find((c) => c.path === "/me/events")!.body)).toMatchObject({
      isOnlineMeeting: true,
      onlineMeetingProvider: "teamsForBusiness",
      transactionId: b.id,
    });
    expect((await ben.api.del(`/meetings/${b.id}`)).status).toBe(200);
    expect(microsoft.calls.some((c) => c.path === `/me/events/${encodeURIComponent("AAMk/ms=1")}/cancel`)).toBe(true);
  });

  it("asks to connect again when the sign-in ended, and can still cancel in Workloop", async () => {
    const b = meeting();
    expect((await ana.api.post("/meetings", b)).status).toBe(201);
    expect((await ana.api.del("/calendar/connections/google")).status).toBe(200);
    expect(google.calls.some((c) => c.path === "/revoke" && c.body.includes("g-refresh"))).toBe(true);
    expect((await ana.api.del(`/meetings/${b.id}`)).body).toEqual({ ok: true, provider_cancelled: false });

    await connect(ana, "google");
    // Saved tokens this server can't open count as "connect again", like an ended sign-in.
    await admin.from("calendar_connections").update({ sealed: "v1.broken" }).eq("user_id", ana.id);
    const r = await ana.api.post("/meetings", meeting());
    expect(r.status).toBe(409);
    expect(r.body.error.details.reconnect).toBe(true);
    expect((await ana.api.get("/calendar")).body.providers[0].connected.expired).toBe(true);
  });

  it("people can switch meeting notifications off", async () => {
    const r = await cleo.api.patch("/notifications/prefs", { kinds: { meeting: false }, email_kinds: { meeting: false } });
    expect(r.status).toBe(200);
    expect(r.body.prefs.kinds.meeting).toBe(false);
  });
});

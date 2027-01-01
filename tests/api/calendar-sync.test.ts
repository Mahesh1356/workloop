/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateKeyPairSync, createVerify, randomUUID } from "node:crypto";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { BASE_URL } from "../helpers/env";
import { admin, makeApi, type TestUser } from "../helpers/users";
import { user } from "./integrations-fixtures";

type Call = { method: string; path: string; body: string; headers: IncomingHttpHeaders };
type Answer = { status?: number; json?: unknown };

/** A fake Google, Microsoft or Zoom on a fixed port (the app reads WORKLOOP_TEST_*_API). */
function fake(port: number, answer: (c: Call) => Answer) {
  const calls: Call[] = [];
  const server: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const c = { method: req.method ?? "", path: req.url ?? "", body, headers: req.headers };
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

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const idToken = (email: string) => `x.${b64({ email })}.x`;
const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
/** Graph gives UTC times without a zone. */
const msTime = (iso: string) => ({ dateTime: iso.replace("Z", ""), timeZone: "UTC" });

/** A ping as Google or Microsoft sends it: no cookies, its own headers. */
async function push(path: string, headers: Record<string, string> = {}, body?: unknown) {
  const res = await fetch(`${BASE_URL}/api/v1${path}`, {
    method: "POST",
    headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, text: await res.text() };
}

async function until<T>(get: () => Promise<T | undefined | null | false> | T | undefined | null | false, ms = 15_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await get();
    if (v) return v as T;
    if (Date.now() > end) throw new Error("timed out waiting");
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** WL-57, WL-58: reading members' calendars, pings, company-wide access, Zoom, and who sees what. */
describe("calendar sync", () => {
  let owner: TestUser, ana: TestUser, ben: TestUser, cleo: TestUser, guest: TestUser;
  const start = at(3);
  const end = at(4);

  // Ana's Google Calendar. Events can be changed during the test.
  let googleEvents: any[] = [];
  let googleMade: any = null;
  const google = fake(4560, (c) => {
    if (c.path === "/token") {
      return {
        json: {
          access_token: "g-access",
          refresh_token: "g-refresh",
          expires_in: 3600,
          scope: "openid https://www.googleapis.com/auth/calendar.events.owned https://www.googleapis.com/auth/calendar.events.readonly",
          id_token: idToken(ana.email),
        },
      };
    }
    if (c.path.startsWith("/calendars/primary/events/watch")) return { json: { resourceId: "res-1", expiration: String(Date.now() + 7 * 86_400_000) } };
    if (c.path.startsWith("/calendars/primary/events?") && c.method === "GET") return { json: { items: googleEvents } };
    if (c.path.startsWith("/calendars/primary/events") && c.method === "POST") {
      const b = JSON.parse(c.body);
      googleMade = { ...b, iCalUID: `${b.id}@google.com` };
      return { json: { id: b.id, iCalUID: `${b.id}@google.com`, hangoutLink: b.location ? undefined : "https://meet.google.com/abc-defg-hij" } };
    }
    return {};
  });

  // Ben's Outlook (his own connection) and, with company-wide access, anyone's.
  const outlook: Record<string, any[]> = {};
  let subscription = 0;
  const microsoft = fake(4561, (c) => {
    if (c.path === "/token") {
      if (c.body.includes("grant_type=client_credentials")) return { json: { access_token: `x.${b64({ roles: ["Calendars.Read"] })}.x`, expires_in: 3600 } };
      return { json: { access_token: "m-access", refresh_token: "m-refresh", expires_in: 3600, id_token: idToken(ben.email) } };
    }
    if (c.path.startsWith("/me/calendar?")) return { json: { allowedOnlineMeetingProviders: ["teamsForBusiness"] } };
    const view = /^\/(me|users\/([^/]+))\/calendarView\?/.exec(c.path);
    if (view) return { json: { value: outlook[view[2] ? decodeURIComponent(view[2]) : ben.email] ?? [] } };
    if (c.path === "/subscriptions" && c.method === "POST") return { json: { id: `sub-${++subscription}`, expirationDateTime: at(70) } };
    return { status: 202 };
  });

  const zoom = fake(4562, (c) => {
    if (c.path === "/oauth/token") return { json: { access_token: "z-access", refresh_token: "z-refresh", expires_in: 3600 } };
    if (c.path === "/users/me") return { json: { email: "ana@zoom.test" } };
    if (c.path === "/users/me/meetings" && c.method === "POST") return { json: { id: 987654321, join_url: "https://acme.zoom.us/j/987654321" } };
    if (c.path.startsWith("/meetings/") && c.method === "DELETE") return { status: 204 };
    return { status: 404 };
  });

  const setUp = async (provider: string, o: Record<string, unknown>) => {
    const apps = (await owner.api.get("/admin/calendar-apps")).body.apps;
    const version = apps.find((a: any) => a.provider === provider).version;
    const r = await owner.api.patch(`/admin/calendar-apps/${provider}`, { version, client_secret: "very-secret", enabled: true, ...o });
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
  const items = async (u: TestUser) => (await u.api.get(`/calendar/events?from=${at(-24)}&to=${at(24 * 20)}`)).body.items as any[];
  const googleMeeting = (o: Record<string, unknown> = {}) => ({
    id: "g1",
    iCalUID: "shared-1@google.com",
    summary: "Roadmap",
    description: "<p>Q1 plans</p>",
    start: { dateTime: start },
    end: { dateTime: end },
    organizer: { email: ana.email, self: true },
    attendees: [
      { email: ana.email, self: true, responseStatus: "accepted" },
      { email: ben.email, responseStatus: "accepted" },
      { email: "client@outside.test" },
    ],
    hangoutLink: "https://meet.google.com/xyz-abcd-efg",
    ...o,
  });

  beforeAll(async () => {
    [owner, ana, ben, cleo, guest] = await Promise.all([
      user("owner", "sowner"),
      user("member", "sana"),
      user("member", "sben"),
      user("member", "scleo"),
      user("guest", "sguest"),
    ]);
    await Promise.all([google.start(), microsoft.start(), zoom.start()]);
    await setUp("google", { client_id: "123.apps.googleusercontent.com" });
    await setUp("microsoft", { client_id: "0f0f0f0f-0000-4000-8000-000000000000", tenant_id: "acme.onmicrosoft.com" });
  });
  afterAll(async () => {
    await admin.from("calendar_apps").delete().in("provider", ["google", "microsoft", "zoom"]);
    await admin.from("calendar_sync").delete().in("user_id", [ana.id, ben.id, cleo.id]);
    await Promise.all([google.stop(), microsoft.stop(), zoom.stop()]);
  });

  it("guests and signed-out people can't read the calendar", async () => {
    const path = `/calendar/events?from=${at(0)}&to=${at(5)}`;
    expect((await guest.api.get(path)).status).toBe(403);
    expect((await makeApi().get(path)).status).toBe(401);
    expect((await ana.api.get(`/calendar/events?from=${at(0)}&to=${at(24 * 70)}`)).status).toBe(400);
  });

  it("reads a connected Google calendar: meetings and out of office only, titles only for the people in them", async () => {
    googleEvents = [
      googleMeeting(),
      {
        id: "solo",
        iCalUID: "solo@google.com",
        summary: "Write report",
        start: { dateTime: start },
        end: { dateTime: end },
        organizer: { email: ana.email, self: true },
      },
      { id: "focus", eventType: "focusTime", summary: "Focus", start: { dateTime: start }, end: { dateTime: end }, attendees: [{ email: ben.email }] },
      {
        id: "no",
        iCalUID: "no@google.com",
        summary: "Declined",
        start: { dateTime: start },
        end: { dateTime: end },
        attendees: [{ email: ana.email, self: true, responseStatus: "declined" }, { email: ben.email }],
      },
      { id: "ooo", iCalUID: "ooo@google.com", eventType: "outOfOffice", summary: "Dentist", start: { dateTime: at(30) }, end: { dateTime: at(32) } },
    ];
    const { to, back } = await connect(ana, "google");
    expect(to.searchParams.get("scope")).toContain("calendar.events.readonly");
    expect(back.search).toBe("?connected=google");
    expect((await ana.api.get("/calendar")).body.providers[0]).toMatchObject({ provider: "google", calendar: "personal", connected: { can_read: true } });

    const mine = await until(async () => {
      const list = await items(ana);
      return list.length >= 2 ? list : null;
    });
    expect(mine.map((i) => i.title).sort()).toEqual(["Dentist", "Roadmap"]);
    const meeting = mine.find((i) => i.kind === "meeting");
    expect(meeting).toMatchObject({
      source: "calendar",
      in_it: true,
      description: "Q1 plans",
      join_url: "https://meet.google.com/xyz-abcd-efg",
      video: "meet",
      organizer_id: ana.id,
      external_guests: 1,
    });
    expect(meeting.attendee_ids.sort()).toEqual([ana.id, ben.id].sort());

    // Ben is in it without connecting anything; Cleo isn't, so she sees only "Meeting".
    expect((await items(ben)).find((i) => i.id === meeting.id)).toMatchObject({ in_it: true, title: "Roadmap" });
    const theirs = await items(cleo);
    expect(theirs.find((i) => i.id === meeting.id)).toMatchObject({ in_it: false, title: null, description: null, join_url: null });
    expect(theirs.find((i) => i.kind === "out_of_office")).toMatchObject({ title: null, attendee_ids: [ana.id] });
    expect((await cleo.api.get(`/calendar/events/${meeting.id}`)).body.item.title).toBeNull();
    // Only numbers and member ids leave the calendar: no outside emails are kept.
    expect(JSON.stringify(theirs)).not.toContain("outside.test");
    const stored = (await admin.from("calendar_events").select("*").eq("id", meeting.id).single()).data!;
    expect(JSON.stringify(stored)).not.toContain("outside.test");
  });

  it("stores a meeting that's in two calendars once", async () => {
    outlook[ben.email] = [
      {
        id: "AAMk-b1",
        iCalUId: "shared-1@google.com",
        subject: "Roadmap",
        start: msTime(start),
        end: msTime(end),
        organizer: { emailAddress: { address: ana.email } },
        attendees: [{ type: "required", emailAddress: { address: ben.email }, status: { response: "accepted" } }],
        responseStatus: { response: "accepted" },
        showAs: "busy",
      },
    ];
    expect((await connect(ben, "microsoft")).back.search).toBe("?connected=microsoft");
    await until(() => microsoft.calls.some((c) => c.path.startsWith("/me/calendarView")));
    await until(async () => (await admin.from("calendar_event_sources").select("user_id").eq("provider", "microsoft").eq("user_id", ben.id)).data?.length);
    const roadmap = (await items(ben)).filter((i) => i.kind === "meeting");
    expect(roadmap).toHaveLength(1);
    expect((await admin.from("calendar_event_sources").select("user_id,provider").eq("event_id", roadmap[0].id)).data).toHaveLength(2);
  });

  it("a ping with the channel's secret syncs at once; a wrong secret does nothing", async () => {
    const watch = await until(() => google.calls.find((c) => c.path.startsWith("/calendars/primary/events/watch")));
    const { id, token, address } = JSON.parse(watch.body);
    expect(address).toMatch(/\/api\/v1\/calendar\/push\/google$/);
    const saved = (await admin.from("calendar_sync").select("channel_id,channel_hash").eq("user_id", ana.id).eq("provider", "google").single()).data!;
    expect(saved.channel_id).toBe(id);
    expect(saved.channel_hash).not.toContain(token);

    googleEvents = [googleMeeting({ summary: "Roadmap (moved)", start: { dateTime: at(5) }, end: { dateTime: at(6) } })];
    const lists = () => google.calls.filter((c) => c.path.startsWith("/calendars/primary/events?")).length;
    const before = lists();
    const forged = await push("/calendar/push/google", { "x-goog-channel-id": id, "x-goog-channel-token": "guess", "x-goog-resource-state": "exists" });
    expect(forged.status).toBe(204);
    await new Promise((r) => setTimeout(r, 1500));
    expect(lists()).toBe(before);

    await new Promise((r) => setTimeout(r, 15_000)); // past the short wait between syncs
    const ping = await push("/calendar/push/google", { "x-goog-channel-id": id, "x-goog-channel-token": token, "x-goog-resource-state": "exists" });
    expect(ping.status).toBe(204);
    await until(async () => (await items(ana)).some((i) => i.title === "Roadmap (moved)"));
  }, 60_000);

  it("answers Microsoft's check and syncs on its pings", async () => {
    const check = await push("/calendar/push/microsoft?validationToken=hello%20there");
    expect(check.status).toBe(200);
    expect(check.text).toBe("hello there");
    const sub = await until(() => microsoft.calls.find((c) => c.path === "/subscriptions" && c.method === "POST"));
    const { clientState, resource } = JSON.parse(sub.body);
    expect(resource).toBe("me/events");
    const row = (await admin.from("calendar_sync").select("channel_id").eq("user_id", ben.id).eq("provider", "microsoft").single()).data!;

    outlook[ben.email] = [];
    await admin.from("calendar_sync").update({ synced_at: null }).eq("user_id", ben.id).eq("provider", "microsoft");
    const r = await push("/calendar/push/microsoft", {}, { value: [{ subscriptionId: row.channel_id, clientState }] });
    expect(r.status).toBe(202);
    await until(async () => !(await admin.from("calendar_event_sources").select("user_id").eq("user_id", ben.id).eq("provider", "microsoft")).data?.length);
    // Ben's own calendar decides for him now: he's out of it. Ana's copy keeps the meeting.
    const roadmap = (await items(ben)).find((i) => i.kind === "meeting" && i.source === "calendar");
    expect(roadmap).toMatchObject({ in_it: false, title: null, attendee_ids: [ana.id] });
  });

  it("a Workloop meeting isn't shown twice, and follows changes made in Google", async () => {
    const id = randomUUID();
    const made = await ana.api.post("/meetings", {
      id,
      title: "Kickoff",
      description: null,
      starts_at: at(8),
      ends_at: at(9),
      provider: "google",
      attendee_ids: [ben.id],
    });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect((await admin.from("meetings").select("ical_uid").eq("id", id).single()).data!.ical_uid).toBe(`${id.replaceAll("-", "")}@google.com`);

    // The synced copy comes back from Google at a new time.
    googleEvents = [
      {
        id: googleMade.id,
        iCalUID: googleMade.iCalUID,
        summary: "Kickoff",
        start: { dateTime: at(10) },
        end: { dateTime: at(11) },
        organizer: { email: ana.email, self: true },
        attendees: [{ email: ben.email }],
        hangoutLink: "https://meet.google.com/abc-defg-hij",
      },
    ];
    await admin.from("calendar_sync").update({ synced_at: null }).eq("user_id", ana.id).eq("provider", "google");
    const saved = (await admin.from("calendar_sync").select("channel_id").eq("user_id", ana.id).eq("provider", "google").single()).data!;
    const watch = google.calls.filter((c) => c.path.startsWith("/calendars/primary/events/watch")).at(-1)!;
    const ping = () =>
      push("/calendar/push/google", {
        "x-goog-channel-id": saved.channel_id!,
        "x-goog-channel-token": JSON.parse(watch.body).token,
        "x-goog-resource-state": "exists",
      });
    await ping();
    await until(async () => Date.parse((await admin.from("meetings").select("starts_at").eq("id", id).single()).data!.starts_at) > Date.parse(at(9.5)));
    const kickoff = (await items(ben)).filter((i) => i.title === "Kickoff");
    expect(kickoff).toHaveLength(1);
    expect(kickoff[0].source).toBe("workloop");

    // Deleted in Google: cancelled in Workloop, and Ben is told.
    googleEvents = [];
    await admin.from("calendar_sync").update({ synced_at: null }).eq("user_id", ana.id).eq("provider", "google");
    await ping();
    await until(async () => (await admin.from("meetings").select("cancelled_at").eq("id", id).single()).data!.cancelled_at);
    const told = (await admin.from("notifications").select("changes").eq("user_id", ben.id).eq("entity_id", id).order("created_at")).data!;
    expect(told.map((n) => n.changes)).toEqual([["invited"], ["cancelled"]]);
  });

  it("company-wide Microsoft access needs an admin's approval, then shows people who never connected", async () => {
    for (const u of [ana, guest]) expect((await u.api.get("/admin/calendar-apps/microsoft/consent")).status).toBe(403);
    const apps = (await owner.api.get("/admin/calendar-apps")).body.apps;
    expect((await owner.api.patch("/admin/calendar-apps/microsoft", { version: apps[1].version, org_enabled: true })).status).toBe(400);

    const go = await owner.api.get("/admin/calendar-apps/microsoft/consent");
    expect(go.status).toBe(302);
    const to = new URL(go.headers.get("location")!);
    expect(to.origin + to.pathname).toBe("https://login.microsoftonline.com/acme.onmicrosoft.com/v2.0/adminconsent");
    const back = await owner.api.get(`/calendar/callback/microsoft?admin_consent=True&tenant=acme&state=${to.searchParams.get("state")}`);
    expect(new URL(back.headers.get("location")!).pathname + new URL(back.headers.get("location")!).search).toBe("/settings/meetings?org=microsoft");
    expect((await owner.api.get("/admin/calendar-apps")).body.apps[1]).toMatchObject({ provider: "microsoft", org_enabled: true });
    expect((await cleo.api.get("/calendar")).body.providers[1].calendar).toBe("org");

    outlook[cleo.email] = [
      {
        id: "c1",
        iCalUId: "cleo-ooo",
        subject: "Holiday",
        isAllDay: true,
        showAs: "oof",
        start: { dateTime: "2027-01-10T00:00:00" },
        end: { dateTime: "2027-01-12T00:00:00" },
        attendees: [],
      },
    ];
    outlook[cleo.email][0].start = msTime(at(48).slice(0, 10) + "T00:00:00.000Z");
    outlook[cleo.email][0].end = msTime(at(96).slice(0, 10) + "T00:00:00.000Z");
    // Disconnecting (even with nothing connected) re-reads the calendar; company-wide access takes over.
    expect((await cleo.api.del("/calendar/connections/microsoft")).status).toBe(200);
    await until(() => microsoft.calls.some((c) => c.path.startsWith(`/users/${encodeURIComponent(cleo.email)}/calendarView`)));
    const away = await until(async () => (await items(ana)).find((i) => i.kind === "out_of_office" && i.attendee_ids[0] === cleo.id));
    expect(away).toMatchObject({ all_day: true, title: null });
    expect((await items(cleo)).find((i) => i.id === away.id).title).toBe("Holiday");

    const v = (await owner.api.get("/admin/calendar-apps")).body.apps[1].version;
    expect((await owner.api.patch("/admin/calendar-apps/microsoft", { version: v, org_enabled: false })).status).toBe(200);
  });

  it("Google company-wide access: checks the service account key and signs as the member", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const key = JSON.stringify({
      type: "service_account",
      client_email: "workloop@acme.iam.gserviceaccount.com",
      private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
    });
    const v = () => owner.api.get("/admin/calendar-apps").then((r) => r.body.apps[0].version);
    expect((await owner.api.patch("/admin/calendar-apps/google", { version: await v(), service_account: "{}" })).status).toBe(400);
    expect((await owner.api.patch("/admin/calendar-apps/google", { version: await v(), org_enabled: true })).status).toBe(400);
    const domain = owner.email.split("@")[1];
    const r = await owner.api.patch("/admin/calendar-apps/google", { version: await v(), service_account: key, org_domains: domain });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(JSON.stringify(r.body)).not.toContain("PRIVATE KEY");
    expect(r.body.apps[0]).toMatchObject({ service_account_email: "workloop@acme.iam.gserviceaccount.com", org_domains: [domain] });

    const asked = google.calls.find((c) => c.path === "/token" && c.body.includes("jwt-bearer"))!;
    const jwt = new URLSearchParams(asked.body).get("assertion")!;
    const [h, c, s] = jwt.split(".");
    expect(JSON.parse(Buffer.from(c!, "base64url").toString())).toMatchObject({
      iss: "workloop@acme.iam.gserviceaccount.com",
      sub: owner.email,
      scope: "https://www.googleapis.com/auth/calendar.events.readonly",
    });
    expect(createVerify("RSA-SHA256").update(`${h}.${c}`).verify(publicKey, s!, "base64url")).toBe(true);

    const off = await owner.api.patch("/admin/calendar-apps/google", { version: await v(), service_account: null });
    expect(off.body.apps[0]).toMatchObject({ service_account_email: null, org_enabled: false });
  });

  it("schedules Zoom meetings with the invitation from the organizer's calendar, and cancels both", async () => {
    await setUp("zoom", { client_id: "zoomClientId123" });
    const { to, back } = await connect(ana, "zoom");
    expect(to.origin + to.pathname).toBe("https://zoom.us/oauth/authorize");
    expect(back.search).toBe("?connected=zoom");
    const basic = zoom.calls.find((c) => c.path === "/oauth/token")!.headers.authorization;
    expect(basic).toBe(`Basic ${Buffer.from("zoomClientId123:very-secret").toString("base64")}`);

    const id = randomUUID();
    const r = await ana.api.post("/meetings", {
      id,
      title: "Zoom sync",
      description: "Notes",
      starts_at: at(12),
      ends_at: at(12.5),
      provider: "zoom",
      attendee_ids: [ben.id],
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.meeting).toMatchObject({ provider: "zoom", join_url: "https://acme.zoom.us/j/987654321" });
    expect(JSON.parse(zoom.calls.find((c) => c.path === "/users/me/meetings")!.body)).toMatchObject({
      topic: "Zoom sync",
      duration: 30,
      timezone: "UTC",
      type: 2,
    });
    // The invitation is a Google event carrying the Zoom link, not a Meet.
    expect(googleMade).toMatchObject({ summary: "Zoom sync", location: "https://acme.zoom.us/j/987654321" });
    expect(googleMade.conferenceData).toBeUndefined();
    expect((await admin.from("meetings").select("calendar_provider,calendar_event_id").eq("id", id).single()).data).toEqual({
      calendar_provider: "google",
      calendar_event_id: googleMade.id,
    });

    expect((await ana.api.del(`/meetings/${id}`)).body).toEqual({ ok: true, provider_cancelled: true });
    expect(zoom.calls.some((c) => c.method === "DELETE" && c.path.startsWith("/meetings/987654321"))).toBe(true);
    expect(google.calls.some((c) => c.method === "DELETE" && c.path.includes(googleMade.id))).toBe(true);
  });

  it("disconnecting stops the pings and takes the calendar off", async () => {
    expect((await ana.api.del("/calendar/connections/google")).status).toBe(200);
    expect(google.calls.some((c) => c.path === "/channels/stop")).toBe(true);
    await until(async () => !(await admin.from("calendar_event_sources").select("user_id").eq("user_id", ana.id).eq("provider", "google")).data?.length);
    expect((await items(ana)).filter((i) => i.source === "calendar" && i.kind === "out_of_office" && i.attendee_ids.includes(ana.id))).toHaveLength(0);
    expect((await admin.from("calendar_sync").select("user_id").eq("user_id", ana.id).eq("provider", "google")).data).toHaveLength(0);
  });
});

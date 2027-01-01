import "server-only";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { env, testHooksOn } from "@/lib/server/env";
import { createServiceClient } from "@/lib/server/supabase";
import { CALENDAR_PROVIDERS, type CalendarProvider } from "@/lib/shared/meetings";
import { fromGoogle, fromMicrosoft, syncRange, type GoogleEvent, type MicrosoftEvent, type SyncedEvent } from "./events";
import { googleDelegatedToken, microsoftAppToken } from "./org-access";
import { HttpError, MeetingError, call } from "./providers";
import { accessToken, loadApps, markExpired, orgCovers, usable, type CalendarApp } from "./store";

/**
 * Calendar sync (WL-57, WL-58). Each member's main calendar is read for the synced range and
 * saved with calendar_apply, which stores each meeting once and lets go of what's gone. It runs:
 *  - seconds after a change, when Google or Microsoft pings /api/v1/calendar/push/*;
 *  - every 10 minutes as a backup, from the scheduler (runCalendarJobs);
 *  - right after someone connects their account.
 * Reading the whole range each time (rather than only changes) keeps it simple and always right;
 * a member's month is a few hundred events at most.
 */
const MAX_EVENTS = 3000;
const DEBOUNCE_MS = 15_000;
const BACKUP_EVERY_MS = 10 * 60_000;
const RENEW_BEFORE_MS = 24 * 3_600_000;
const EVERYTHING = { from: new Date("2000-01-01T00:00:00Z"), to: new Date("2100-01-01T00:00:00Z") };

type Reader = { source: "org" | "personal"; token: string; email: string; /** Microsoft: /me or /users/{email} */ base: string };
type Member = { user_id: string; email: string };

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const MS_SELECT =
  "id,iCalUId,subject,bodyPreview,isAllDay,isCancelled,showAs,start,end,location,organizer,responseStatus,attendees,onlineMeeting,onlineMeetingUrl";

/** How Workloop can read this member's calendar: the company's access first, else their own connection. */
async function reader(m: Member, provider: CalendarProvider, app: CalendarApp): Promise<Reader | null> {
  if (orgCovers(app, m.email)) {
    const creds = { clientId: app.client_id!, clientSecret: app.secret!, tenantId: app.tenant_id };
    const token = provider === "microsoft" ? await microsoftAppToken(creds) : await googleDelegatedToken(app.service_account!, m.email);
    return { source: "org", token, email: m.email, base: provider === "microsoft" ? `/users/${encodeURIComponent(m.email)}` : "" };
  }
  if (!usable(app)) return null;
  const { data } = await createServiceClient()
    .from("calendar_connections")
    .select("email,status,can_read")
    .eq("user_id", m.user_id)
    .eq("provider", provider)
    .maybeSingle();
  if (!data || data.status !== "ok" || !data.can_read) return null;
  return { source: "personal", token: await accessToken(m.user_id, provider), email: data.email, base: "/me" };
}

async function listGoogle(r: Reader, from: Date, to: Date): Promise<SyncedEvent[]> {
  const out: SyncedEvent[] = [];
  let page: string | undefined;
  let seen = 0;
  do {
    const q = new URLSearchParams({ singleEvents: "true", orderBy: "startTime", maxResults: "250", timeMin: from.toISOString(), timeMax: to.toISOString() });
    if (page) q.set("pageToken", page);
    const res = await call<{ items?: GoogleEvent[]; nextPageToken?: string }>("google", r.token, "GET", `/calendars/primary/events?${q}`);
    for (const e of res.items ?? []) {
      const s = fromGoogle(e, r.email);
      if (s) out.push(s);
    }
    seen += res.items?.length ?? 0;
    if (seen > MAX_EVENTS) throw new MeetingError("This calendar has too many events to show.");
    page = res.nextPageToken;
  } while (page);
  return out;
}

async function listMicrosoft(r: Reader, from: Date, to: Date): Promise<SyncedEvent[]> {
  const out: SyncedEvent[] = [];
  let next: string | undefined =
    `${r.base}/calendarView?${new URLSearchParams({ startDateTime: from.toISOString(), endDateTime: to.toISOString(), $top: "100", $select: MS_SELECT })}`;
  let seen = 0;
  while (next) {
    const res: { value?: MicrosoftEvent[]; "@odata.nextLink"?: string } = await call("microsoft", r.token, "GET", next, undefined, {
      Prefer: 'outlook.timezone="UTC"',
    });
    for (const e of res.value ?? []) {
      const s = fromMicrosoft(e, r.email);
      if (s) out.push(s);
    }
    seen += res.value?.length ?? 0;
    if (seen > MAX_EVENTS) throw new MeetingError("This calendar has too many events to show.");
    next = res["@odata.nextLink"];
  }
  return out;
}

/** Where Google and Microsoft send change pings: needs a public https address (not on localhost). */
function pushAddress(provider: CalendarProvider): string | null {
  const base = env.appUrl?.replace(/\/$/, "");
  if (!base || (!base.startsWith("https://") && !testHooksOn())) return null;
  return `${base}/api/v1/calendar/push/${provider}`;
}

type SyncRow = {
  user_id: string;
  provider: string;
  source: string;
  channel_id: string | null;
  resource_id: string | null;
  channel_expires_at: string | null;
  synced_at: string | null;
};

/** Stop the provider's pings for a channel. Best effort: it also runs out on its own. */
async function stopChannel(provider: CalendarProvider, row: SyncRow, token: string | null) {
  if (!row.channel_id || !token) return;
  try {
    if (provider === "google") await call("google", token, "POST", "/channels/stop", { id: row.channel_id, resourceId: row.resource_id });
    else await call("microsoft", token, "DELETE", `/subscriptions/${encodeURIComponent(row.channel_id)}`);
  } catch (e) {
    if (!(e instanceof HttpError && (e.status === 404 || e.status === 410)))
      console.error(`[calendar] couldn't stop ${provider} pings:`, e instanceof Error ? e.message : e);
  }
}

/** Make sure Google or Microsoft pings Workloop when this calendar changes; renew before it runs out. */
async function keepChannel(provider: CalendarProvider, userId: string, r: Reader, row: SyncRow | null) {
  const address = pushAddress(provider);
  if (!address) return;
  const live = row?.channel_id && row.channel_expires_at && Date.parse(row.channel_expires_at) > Date.now() + RENEW_BEFORE_MS && row.source === r.source;
  if (live) return;
  const svc = createServiceClient();
  const secret = randomBytes(32).toString("base64url");
  if (provider === "microsoft" && row?.channel_id && row.source === r.source) {
    // A subscription can be moved on; a new one only when it's gone.
    const expires = new Date(Date.now() + 4200 * 60_000).toISOString();
    try {
      await call("microsoft", r.token, "PATCH", `/subscriptions/${encodeURIComponent(row.channel_id)}`, { expirationDateTime: expires });
      await svc.from("calendar_sync").update({ channel_expires_at: expires }).eq("user_id", userId).eq("provider", provider);
      return;
    } catch (e) {
      if (!(e instanceof HttpError && e.status === 404)) throw e;
    }
  } else if (row?.channel_id) {
    await stopChannel(provider, row, r.token);
  }
  let made: { id: string; resource: string | null; expires: string };
  if (provider === "google") {
    const id = randomUUID();
    const c = await call<{ resourceId?: string; expiration?: string }>("google", r.token, "POST", "/calendars/primary/events/watch", {
      id,
      type: "web_hook",
      address,
      token: secret,
      params: { ttl: "604800" },
    });
    made = { id, resource: c.resourceId ?? null, expires: new Date(c.expiration ? Number(c.expiration) : Date.now() + 7 * 86_400_000).toISOString() };
  } else {
    const c = await call<{ id: string; expirationDateTime?: string }>("microsoft", r.token, "POST", "/subscriptions", {
      changeType: "created,updated,deleted",
      notificationUrl: address,
      resource: r.source === "org" ? `users/${r.email}/events` : "me/events",
      expirationDateTime: new Date(Date.now() + 4200 * 60_000).toISOString(),
      clientState: secret,
    });
    made = { id: c.id, resource: null, expires: c.expirationDateTime ?? new Date(Date.now() + 4200 * 60_000).toISOString() };
  }
  await svc
    .from("calendar_sync")
    .update({ channel_id: made.id, channel_hash: hash(secret), resource_id: made.resource, channel_expires_at: made.expires })
    .eq("user_id", userId)
    .eq("provider", provider);
}

/** Stop syncing someone's calendar and take their meetings off the Calendar. */
export async function stopSync(userId: string, provider: CalendarProvider, token: string | null = null) {
  const svc = createServiceClient();
  const { data: row } = await svc.from("calendar_sync").select("*").eq("user_id", userId).eq("provider", provider).maybeSingle();
  if (row) await stopChannel(provider, row, token);
  await svc.from("calendar_sync").delete().eq("user_id", userId).eq("provider", provider);
  const { error } = await svc.rpc("calendar_apply", {
    p_user: userId,
    p_provider: provider,
    p_from: EVERYTHING.from.toISOString(),
    p_to: EVERYTHING.to.toISOString(),
    p_events: [],
  });
  if (error) throw error;
}

/**
 * Read one member's calendar and save it. Never throws for provider problems: they're kept on
 * the sync row (and an ended personal sign-in asks them to connect again).
 */
export async function syncMember(
  userId: string,
  provider: CalendarProvider,
  o: { force?: boolean } = {},
): Promise<"synced" | "skipped" | "stopped" | "failed"> {
  const svc = createServiceClient();
  const [{ data: m }, apps, { data: row }] = await Promise.all([
    svc.from("profiles").select("user_id,email,workspace_role,deactivated_at").eq("user_id", userId).maybeSingle(),
    loadApps(),
    svc.from("calendar_sync").select("*").eq("user_id", userId).eq("provider", provider).maybeSingle(),
  ]);
  if (!o.force && row?.synced_at && Date.now() - Date.parse(row.synced_at) < DEBOUNCE_MS) return "skipped";
  const app = apps.find((a) => a.provider === provider)!;
  let r: Reader | null = null;
  try {
    if (m && !m.deactivated_at && m.workspace_role !== "guest") r = await reader(m, provider, app);
  } catch (e) {
    return fail(userId, provider, e, row?.source ?? "personal");
  }
  if (!r) {
    if (row) await stopSync(userId, provider);
    return "stopped";
  }
  await svc.from("calendar_sync").upsert({ user_id: userId, provider, source: r.source }, { onConflict: "user_id,provider" });
  try {
    const { from, to } = syncRange();
    const events = provider === "google" ? await listGoogle(r, from, to) : await listMicrosoft(r, from, to);
    const saved = await svc.rpc("calendar_apply", {
      p_user: userId,
      p_provider: provider,
      p_from: from.toISOString(),
      p_to: to.toISOString(),
      p_events: events,
    });
    if (saved.error) throw saved.error;
    await svc.from("calendar_sync").update({ synced_at: new Date().toISOString(), error: null }).eq("user_id", userId).eq("provider", provider);
    await keepChannel(provider, userId, r, row?.source === r.source ? row : null).catch((e) =>
      console.error(`[calendar] ${provider} pings for ${userId}:`, e instanceof Error ? e.message : e),
    );
    return "synced";
  } catch (e) {
    return fail(userId, provider, e, r.source);
  }
}

async function fail(userId: string, provider: CalendarProvider, e: unknown, source: string): Promise<"failed"> {
  const svc = createServiceClient();
  const gone = e instanceof HttpError && (e.status === 404 || e.status === 403);
  const message =
    e instanceof MeetingError
      ? e.message
      : gone && source === "org"
        ? "This person's calendar isn't in the company's account."
        : e instanceof HttpError && e.status === 401
          ? "The sign-in to read this calendar has ended."
          : "Couldn't read this calendar. Workloop tries again in a few minutes.";
  if (!(e instanceof MeetingError) && !gone) console.error(`[calendar] sync ${provider} for ${userId} failed:`, e instanceof Error ? e.message : e);
  if (source === "personal" && ((e instanceof MeetingError && e.reconnect) || (e instanceof HttpError && e.status === 401)))
    await markExpired(userId, provider);
  await svc
    .from("calendar_sync")
    .upsert(
      { user_id: userId, provider, source: source === "org" ? "org" : "personal", synced_at: new Date().toISOString(), error: message.slice(0, 300) },
      { onConflict: "user_id,provider" },
    );
  return "failed";
}

/** The member a push ping is for, when its channel and secret match. */
export async function channelOwner(provider: CalendarProvider, channelId: string, secret: string): Promise<string | null> {
  if (!channelId || !secret || channelId.length > 200 || secret.length > 200) return null;
  const { data } = await createServiceClient()
    .from("calendar_sync")
    .select("user_id,channel_hash")
    .eq("provider", provider)
    .eq("channel_id", channelId)
    .maybeSingle();
  if (!data?.channel_hash) return null;
  const a = Buffer.from(hash(secret));
  const b = Buffer.from(data.channel_hash);
  return a.length === b.length && timingSafeEqual(a, b) ? data.user_id : null;
}

/**
 * The scheduler's part (every 2 minutes): a few members whose backup sync is due, stop syncing
 * people who left or lost access, and let go of events before the synced range.
 */
export async function runCalendarJobs(o: { budgetMs?: number; perRun?: number } = {}) {
  const started = Date.now();
  const budget = o.budgetMs ?? 40_000;
  const svc = createServiceClient();
  const apps = await loadApps();
  const calendarApps = apps.filter((a) => (CALENDAR_PROVIDERS as readonly string[]).includes(a.provider) && usable(a));
  const [{ data: people, error: e1 }, { data: conns, error: e2 }, { data: rows, error: e3 }] = await Promise.all([
    svc.from("profiles").select("user_id,email").is("deactivated_at", null).neq("workspace_role", "guest"),
    svc.from("calendar_connections").select("user_id,provider").eq("status", "ok").eq("can_read", true),
    svc.from("calendar_sync").select("user_id,provider,synced_at,channel_expires_at"),
  ]);
  if (e1 || e2 || e3) throw e1 ?? e2 ?? e3;

  const wanted = new Set<string>();
  for (const a of calendarApps) {
    for (const p of people ?? []) {
      if (orgCovers(a, p.email) || conns?.some((c) => c.user_id === p.user_id && c.provider === a.provider)) wanted.add(`${p.user_id}|${a.provider}`);
    }
  }
  // People who left, or whose access ended: stop and clean up.
  for (const r of rows ?? []) {
    if (!wanted.has(`${r.user_id}|${r.provider}`))
      await syncMember(r.user_id, r.provider as CalendarProvider, { force: true }).catch((e) => console.error("[calendar] cleanup failed:", e));
  }
  const due = [...wanted]
    .map((k) => {
      const [user_id, provider] = k.split("|") as [string, CalendarProvider];
      const r = rows?.find((x) => x.user_id === user_id && x.provider === provider);
      const last = r?.synced_at ? Date.parse(r.synced_at) : 0;
      const renew = !!r?.channel_expires_at && Date.parse(r.channel_expires_at) < Date.now() + RENEW_BEFORE_MS;
      return { user_id, provider, last, due: Date.now() - last > BACKUP_EVERY_MS || renew };
    })
    .filter((x) => x.due)
    .sort((a, b) => a.last - b.last)
    .slice(0, o.perRun ?? 8);
  let synced = 0;
  for (const d of due) {
    if (Date.now() - started > budget) break;
    if ((await syncMember(d.user_id, d.provider, { force: true })) === "synced") synced++;
  }
  await svc.rpc("calendar_trim", { p_before: new Date(syncRange().from.getTime() - 7 * 86_400_000).toISOString() });
  return { synced, due: due.length };
}

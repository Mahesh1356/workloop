import "server-only";
import { createHash } from "node:crypto";
import { testHooksOn } from "@/lib/server/env";
import type { MeetingProvider } from "@/lib/shared/meetings";

/**
 * Google Calendar, Microsoft Graph and Zoom, called as the person who connected their account.
 *  - Google: calendar.events.owned (make and delete events on calendars you own) and
 *    calendar.events.readonly (read events, so the Calendar shows their meetings)
 *  - Microsoft: Calendars.ReadWrite (the least Graph offers for making events; it also reads)
 *  - Zoom: the scopes set on the Zoom app (make and delete meetings, read the account's email)
 */
export type AppCredentials = { clientId: string; clientSecret: string; tenantId: string | null };
export type Tokens = { access_token: string; refresh_token: string; expires_at: number };
export type NewMeeting = {
  id: string;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string;
  attendees: { email: string; name: string }[];
};

/** A message people can act on. `reconnect`: the saved sign-in no longer works. */
export class MeetingError extends Error {
  constructor(
    message: string,
    readonly reconnect = false,
  ) {
    super(message);
  }
}

export const GOOGLE_READ_SCOPE = "https://www.googleapis.com/auth/calendar.events.readonly";
const SCOPES: Record<MeetingProvider, string> = {
  google: `openid email https://www.googleapis.com/auth/calendar.events.owned ${GOOGLE_READ_SCOPE}`,
  microsoft: "openid email profile offline_access https://graph.microsoft.com/Calendars.ReadWrite",
  zoom: "",
};
export const COMPANY: Record<MeetingProvider, string> = { google: "Google", microsoft: "Microsoft", zoom: "Zoom" };

/** API tests point these at a fake server on this machine. */
export const fake = (p: MeetingProvider) =>
  testHooksOn()
    ? { google: process.env.WORKLOOP_TEST_GOOGLE_API, microsoft: process.env.WORKLOOP_TEST_MICROSOFT_API, zoom: process.env.WORKLOOP_TEST_ZOOM_API }[p]
    : undefined;
export const login = (tenant: string | null) => `https://login.microsoftonline.com/${encodeURIComponent(tenant || "organizations")}/oauth2/v2.0`;
const tokenUrl = (p: MeetingProvider, app: AppCredentials) =>
  fake(p)
    ? `${fake(p)}${p === "zoom" ? "/oauth/token" : "/token"}`
    : { google: "https://oauth2.googleapis.com/token", microsoft: `${login(app.tenantId)}/token`, zoom: "https://zoom.us/oauth/token" }[p];
export const apiBase = (p: MeetingProvider) =>
  fake(p) ?? { google: "https://www.googleapis.com/calendar/v3", microsoft: "https://graph.microsoft.com/v1.0", zoom: "https://api.zoom.us/v2" }[p];

/** Where to send someone to allow Workloop, with PKCE and a state value the callback checks. */
export function authorizeUrl(p: MeetingProvider, app: AppCredentials, o: { redirectUri: string; state: string; verifier: string }): string {
  const u = new URL(
    { google: "https://accounts.google.com/o/oauth2/v2/auth", microsoft: `${login(app.tenantId)}/authorize`, zoom: "https://zoom.us/oauth/authorize" }[p],
  );
  const q: Record<string, string> = {
    client_id: app.clientId,
    redirect_uri: o.redirectUri,
    response_type: "code",
    // Zoom takes its scopes from the app's own settings.
    ...(SCOPES[p] ? { scope: SCOPES[p] } : {}),
    state: o.state,
    code_challenge: createHash("sha256").update(o.verifier).digest("base64url"),
    code_challenge_method: "S256",
    // Google only gives a refresh token for offline access, and again only when it asks anew.
    ...(p === "google" ? { access_type: "offline", prompt: "consent" } : p === "microsoft" ? { prompt: "select_account" } : {}),
  };
  for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  return u.toString();
}

type TokenAnswer = { access_token?: string; refresh_token?: string; expires_in?: number; id_token?: string; scope?: string; error?: string };

async function token(p: MeetingProvider, app: AppCredentials, form: Record<string, string>): Promise<TokenAnswer> {
  let res: Response;
  try {
    // Zoom wants the client ID and secret as Basic authentication; Google and Microsoft in the form.
    const basic: Record<string, string> =
      p === "zoom" ? { Authorization: `Basic ${Buffer.from(`${app.clientId}:${app.clientSecret}`).toString("base64")}` } : {};
    res = await fetch(tokenUrl(p, app), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", ...basic },
      body: new URLSearchParams(p === "zoom" ? form : { client_id: app.clientId, client_secret: app.clientSecret, ...form }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch {
    throw new MeetingError(`Couldn't reach ${COMPANY[p]}. Try again in a minute.`);
  }
  const json = (await res.json().catch(() => ({}))) as TokenAnswer;
  if (res.ok && json.access_token) return json;
  if (json.error === "invalid_client" || json.error === "unauthorized_client") {
    throw new MeetingError(`${COMPANY[p]} refused Workloop's client ID or secret. Ask an admin to check Settings › Meetings.`);
  }
  if (json.error === "invalid_grant" || json.error === "interaction_required") {
    throw new MeetingError(`Your ${COMPANY[p]} sign-in has expired. Connect your account again.`, true);
  }
  throw new MeetingError(`${COMPANY[p]} didn't accept the sign-in (${json.error ?? res.status}).`);
}

const expiry = (t: TokenAnswer) => Date.now() + (t.expires_in ?? 3600) * 1000;

/** The account's email, from the ID token (it came straight from the provider over TLS). */
function emailOf(idToken: string | undefined): string | null {
  try {
    const c = JSON.parse(Buffer.from(idToken!.split(".")[1]!, "base64url").toString("utf8")) as { email?: string; preferred_username?: string };
    return c.email ?? c.preferred_username ?? null;
  } catch {
    return null;
  }
}

/**
 * Finish connecting: swap the code for tokens and check the account can make meetings.
 * `canRead`: the account also lets Workloop read its calendar, so its meetings show on the Calendar.
 */
export async function finishConnect(
  p: MeetingProvider,
  app: AppCredentials,
  o: { code: string; verifier: string; redirectUri: string },
): Promise<{ tokens: Tokens; email: string; canRead: boolean }> {
  const t = await token(p, app, { grant_type: "authorization_code", code: o.code, code_verifier: o.verifier, redirect_uri: o.redirectUri });
  if (!t.refresh_token) throw new MeetingError(`${COMPANY[p]} didn't allow lasting access. Connect again and allow everything it asks.`);
  const tokens = { access_token: t.access_token!, refresh_token: t.refresh_token, expires_at: expiry(t) };
  if (p === "zoom") {
    const me = await call<{ email?: string }>(p, tokens.access_token, "GET", "/users/me").catch((e) => {
      throw readable(p, e);
    });
    return { tokens, email: me.email ?? "Zoom account", canRead: false };
  }
  if (p === "google" && !(t.scope ?? "").includes("calendar.events.owned")) {
    throw new MeetingError("Workloop needs the calendar permission to make meetings. Connect again and tick its box.");
  }
  if (p === "microsoft") {
    const cal = await call<{ allowedOnlineMeetingProviders?: string[] }>(p, t.access_token!, "GET", "/me/calendar?$select=allowedOnlineMeetingProviders");
    if (!cal.allowedOnlineMeetingProviders?.includes("teamsForBusiness")) {
      throw new MeetingError("This Microsoft account can't make Teams meetings. Use a work or school account that has Teams.");
    }
  }
  return {
    tokens,
    email: emailOf(t.id_token) ?? `${COMPANY[p]} account`,
    canRead: p === "microsoft" || (t.scope ?? "").split(" ").includes(GOOGLE_READ_SCOPE),
  };
}

export async function refreshTokens(p: MeetingProvider, app: AppCredentials, old: Tokens): Promise<Tokens> {
  const t = await token(p, app, { grant_type: "refresh_token", refresh_token: old.refresh_token });
  // Microsoft and Zoom hand out a new refresh token each time; Google keeps the old one.
  return { access_token: t.access_token!, refresh_token: t.refresh_token ?? old.refresh_token, expires_at: expiry(t) };
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * One API call with an access token. `path` is under the provider's API, or a full address on it
 * (a next-page link); anything else is refused so a token never goes elsewhere.
 */
export async function call<T>(
  p: MeetingProvider,
  accessToken: string,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const base = apiBase(p);
  const url = path.startsWith("https://") || path.startsWith("http://") ? path : `${base}${path}`;
  if (!url.startsWith(`${base}/`)) throw new MeetingError(`${COMPANY[p]} answered with an address Workloop doesn't use.`);
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${accessToken}`, ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch {
    throw new MeetingError(`Couldn't reach ${COMPANY[p]}. Try again in a minute.`);
  }
  if (res.ok) return (await res.json().catch(() => ({}))) as T;
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string }; message?: string };
  throw new HttpError(res.status, json.error?.message ?? json.message ?? "");
}

export function readable(p: MeetingProvider, e: unknown): unknown {
  if (!(e instanceof HttpError)) return e;
  if (e.status === 401) return new MeetingError(`Your ${COMPANY[p]} sign-in has expired. Connect your account again.`, true);
  if (e.status === 429) return new MeetingError(`${COMPANY[p]} is getting too many requests. Try again in a minute.`);
  console.error(`[meetings] ${p} answered ${e.status}: ${e.message.slice(0, 300)}`);
  return new MeetingError(e.status === 403 ? `${COMPANY[p]} doesn't let this account do that.` : `${COMPANY[p]} couldn't do that (error ${e.status}).`);
}

type GoogleEvent = { id: string; iCalUID?: string; hangoutLink?: string; conferenceData?: { createRequest?: { status?: { statusCode?: string } } } };
type MicrosoftEvent = { id: string; iCalUId?: string; onlineMeeting?: { joinUrl?: string } | null };
const GOOGLE_EVENTS = "/calendars/primary/events";
export type MadeEvent = { externalId: string; joinUrl: string; icalUid: string | null };

/**
 * Make the event with its video link. The provider emails the invitations. The meeting's own id
 * goes along, so sending the same request twice doesn't make two meetings.
 * With `link` (a Zoom meeting), the event carries that link instead of making a Meet or Teams one.
 */
export async function createEvent(p: "google" | "microsoft", accessToken: string, m: NewMeeting, link?: string): Promise<MadeEvent> {
  const text = [m.description, link ? `Join: ${link}` : null].filter(Boolean).join("\n\n");
  try {
    if (p === "microsoft") {
      const e = await call<MicrosoftEvent>(p, accessToken, "POST", "/me/events", {
        subject: m.title,
        body: { contentType: "text", content: text },
        start: { dateTime: m.starts_at.replace(/Z$/, ""), timeZone: "UTC" },
        end: { dateTime: m.ends_at.replace(/Z$/, ""), timeZone: "UTC" },
        attendees: m.attendees.map((a) => ({ type: "required", emailAddress: { address: a.email, name: a.name } })),
        ...(link ? { location: { displayName: link } } : { isOnlineMeeting: true, onlineMeetingProvider: "teamsForBusiness" }),
        transactionId: m.id,
      });
      const joinUrl = link ?? e.onlineMeeting?.joinUrl;
      if (joinUrl) return { externalId: e.id, joinUrl, icalUid: e.iCalUId ?? null };
      await cancelEvent(p, accessToken, e.id);
      throw new MeetingError("Microsoft made the event without a Teams link, so it was removed. Check that this account has Teams.");
    }
    const id = m.id.replaceAll("-", "");
    let e: GoogleEvent;
    try {
      e = await call<GoogleEvent>(p, accessToken, "POST", `${GOOGLE_EVENTS}?conferenceDataVersion=1&sendUpdates=all`, {
        id,
        summary: m.title,
        description: text || undefined,
        start: { dateTime: m.starts_at },
        end: { dateTime: m.ends_at },
        attendees: m.attendees.map((a) => ({ email: a.email, displayName: a.name })),
        ...(link ? { location: link } : { conferenceData: { createRequest: { requestId: m.id, conferenceSolutionKey: { type: "hangoutsMeet" } } } }),
      });
    } catch (err) {
      if (!(err instanceof HttpError && err.status === 409)) throw err;
      e = await call<GoogleEvent>(p, accessToken, "GET", `${GOOGLE_EVENTS}/${id}`); // made by an earlier try
    }
    if (link) return { externalId: e.id, joinUrl: link, icalUid: e.iCalUID ?? null };
    // Google adds the Meet link a moment after the event.
    for (let i = 0; !e.hangoutLink && i < 5 && e.conferenceData?.createRequest?.status?.statusCode !== "failure"; i++) {
      await new Promise((r) => setTimeout(r, 600));
      e = await call<GoogleEvent>(p, accessToken, "GET", `${GOOGLE_EVENTS}/${id}`);
    }
    if (e.hangoutLink) return { externalId: e.id, joinUrl: e.hangoutLink, icalUid: e.iCalUID ?? null };
    await cancelEvent(p, accessToken, id);
    throw new MeetingError("Google made the event without a Meet link, so it was removed. Try again.");
  } catch (e) {
    throw readable(p, e);
  }
}

/** Cancel the event (or Zoom meeting) and tell its guests. One that's already gone counts as cancelled. */
export async function cancelEvent(p: MeetingProvider, accessToken: string, externalId: string): Promise<void> {
  const id = encodeURIComponent(externalId);
  try {
    if (p === "google") await call(p, accessToken, "DELETE", `${GOOGLE_EVENTS}/${id}?sendUpdates=all`);
    else if (p === "zoom") await call(p, accessToken, "DELETE", `/meetings/${id}?schedule_for_reminder=true`);
    else await call(p, accessToken, "POST", `/me/events/${id}/cancel`, { comment: "Cancelled in Workloop" });
  } catch (e) {
    if (e instanceof HttpError && (e.status === 404 || e.status === 410)) return;
    throw readable(p, e);
  }
}

/**
 * A Zoom meeting at the given time; Zoom doesn't send invitations, so a calendar event carries it
 * (see createEvent's `link`). Zoom has no way to pass our id, so the caller handles repeats.
 */
export async function createZoomMeeting(accessToken: string, m: NewMeeting): Promise<{ externalId: string; joinUrl: string }> {
  try {
    const z = await call<{ id?: number | string; join_url?: string }>("zoom", accessToken, "POST", "/users/me/meetings", {
      topic: m.title,
      agenda: m.description ?? undefined,
      type: 2,
      start_time: m.starts_at.replace(/\.\d{3}Z$/, "Z"),
      duration: Math.round((Date.parse(m.ends_at) - Date.parse(m.starts_at)) / 60_000),
      timezone: "UTC",
    });
    if (z.id === undefined || !z.join_url?.startsWith("https://")) throw new MeetingError("Zoom didn't give a link for the meeting. Try again.");
    return { externalId: String(z.id), joinUrl: z.join_url };
  } catch (e) {
    throw readable("zoom", e);
  }
}

/** Google can take back the permission right away; Microsoft and Zoom aren't needed here. Best effort. */
export async function revoke(p: MeetingProvider, tokens: Tokens): Promise<void> {
  if (p !== "google") return;
  await fetch(fake(p) ? `${fake(p)}/revoke` : "https://oauth2.googleapis.com/revoke", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token: tokens.refresh_token }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => {});
}

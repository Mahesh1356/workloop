import "server-only";
import { createHash } from "node:crypto";
import { testHooksOn } from "@/lib/server/env";
import type { MeetingProvider } from "@/lib/shared/meetings";

/**
 * Google Calendar and Microsoft Graph, called as the person who connected their account.
 * Workloop asks for the least that can make a meeting, and never reads calendars:
 *  - Google: calendar.events.owned (make and delete events on calendars you own)
 *  - Microsoft: Calendars.ReadWrite (the least Graph offers for making events)
 */
export type AppCredentials = { clientId: string; clientSecret: string; tenantId: string | null };
export type Tokens = { access_token: string; refresh_token: string; expires_at: number };
export type NewMeeting = { id: string; title: string; description: string | null; starts_at: string; ends_at: string; attendees: { email: string; name: string }[] };

/** A message people can act on. `reconnect`: the saved sign-in no longer works. */
export class MeetingError extends Error {
  constructor(message: string, readonly reconnect = false) {
    super(message);
  }
}

const SCOPES: Record<MeetingProvider, string> = {
  google: "openid email https://www.googleapis.com/auth/calendar.events.owned",
  microsoft: "openid email profile offline_access https://graph.microsoft.com/Calendars.ReadWrite",
};
const COMPANY: Record<MeetingProvider, string> = { google: "Google", microsoft: "Microsoft" };

/** API tests point these at a fake server on this machine. */
const fake = (p: MeetingProvider) => (testHooksOn() ? (p === "google" ? process.env.WORKLOOP_TEST_GOOGLE_API : process.env.WORKLOOP_TEST_MICROSOFT_API) : undefined);
const login = (app: AppCredentials) => `https://login.microsoftonline.com/${encodeURIComponent(app.tenantId || "organizations")}/oauth2/v2.0`;
const tokenUrl = (p: MeetingProvider, app: AppCredentials) => (fake(p) ? `${fake(p)}/token` : p === "google" ? "https://oauth2.googleapis.com/token" : `${login(app)}/token`);
const apiBase = (p: MeetingProvider) => fake(p) ?? (p === "google" ? "https://www.googleapis.com/calendar/v3" : "https://graph.microsoft.com/v1.0");

/** Where to send someone to allow Workloop, with PKCE and a state value the callback checks. */
export function authorizeUrl(p: MeetingProvider, app: AppCredentials, o: { redirectUri: string; state: string; verifier: string }): string {
  const u = new URL(p === "google" ? "https://accounts.google.com/o/oauth2/v2/auth" : `${login(app)}/authorize`);
  const q: Record<string, string> = {
    client_id: app.clientId,
    redirect_uri: o.redirectUri,
    response_type: "code",
    scope: SCOPES[p],
    state: o.state,
    code_challenge: createHash("sha256").update(o.verifier).digest("base64url"),
    code_challenge_method: "S256",
    // Google only gives a refresh token for offline access, and again only when it asks anew.
    ...(p === "google" ? { access_type: "offline", prompt: "consent" } : { prompt: "select_account" }),
  };
  for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  return u.toString();
}

type TokenAnswer = { access_token?: string; refresh_token?: string; expires_in?: number; id_token?: string; scope?: string; error?: string };

async function token(p: MeetingProvider, app: AppCredentials, form: Record<string, string>): Promise<TokenAnswer> {
  let res: Response;
  try {
    res = await fetch(tokenUrl(p, app), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, ...form }),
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

/** Finish connecting: swap the code for tokens and check the account can make meetings. */
export async function finishConnect(p: MeetingProvider, app: AppCredentials, o: { code: string; verifier: string; redirectUri: string }): Promise<{ tokens: Tokens; email: string }> {
  const t = await token(p, app, { grant_type: "authorization_code", code: o.code, code_verifier: o.verifier, redirect_uri: o.redirectUri });
  if (!t.refresh_token) throw new MeetingError(`${COMPANY[p]} didn't allow lasting access. Connect again and allow everything it asks.`);
  if (p === "google" && !(t.scope ?? "").includes("calendar.events.owned")) {
    throw new MeetingError("Workloop needs the calendar permission to make meetings. Connect again and tick its box.");
  }
  if (p === "microsoft") {
    const cal = await call<{ allowedOnlineMeetingProviders?: string[] }>(p, t.access_token!, "GET", "/me/calendar?$select=allowedOnlineMeetingProviders");
    if (!cal.allowedOnlineMeetingProviders?.includes("teamsForBusiness")) {
      throw new MeetingError("This Microsoft account can't make Teams meetings. Use a work or school account that has Teams.");
    }
  }
  return { tokens: { access_token: t.access_token!, refresh_token: t.refresh_token, expires_at: expiry(t) }, email: emailOf(t.id_token) ?? `${COMPANY[p]} account` };
}

export async function refreshTokens(p: MeetingProvider, app: AppCredentials, old: Tokens): Promise<Tokens> {
  const t = await token(p, app, { grant_type: "refresh_token", refresh_token: old.refresh_token });
  // Microsoft hands out a new refresh token each time; Google keeps the old one.
  return { access_token: t.access_token!, refresh_token: t.refresh_token ?? old.refresh_token, expires_at: expiry(t) };
}

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function call<T>(p: MeetingProvider, accessToken: string, method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${apiBase(p)}${path}`, {
      method,
      headers: { Authorization: `Bearer ${accessToken}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch {
    throw new MeetingError(`Couldn't reach ${COMPANY[p]}. Try again in a minute.`);
  }
  if (res.ok) return (await res.json().catch(() => ({}))) as T;
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
  throw new HttpError(res.status, json.error?.message ?? "");
}

function readable(p: MeetingProvider, e: unknown): unknown {
  if (!(e instanceof HttpError)) return e;
  if (e.status === 401) return new MeetingError(`Your ${COMPANY[p]} sign-in has expired. Connect your account again.`, true);
  if (e.status === 429) return new MeetingError(`${COMPANY[p]} is getting too many requests. Try again in a minute.`);
  console.error(`[meetings] ${p} answered ${e.status}: ${e.message.slice(0, 300)}`);
  return new MeetingError(e.status === 403 ? `${COMPANY[p]} doesn't let this account do that.` : `${COMPANY[p]} couldn't do that (error ${e.status}).`);
}

type GoogleEvent = { id: string; hangoutLink?: string; conferenceData?: { createRequest?: { status?: { statusCode?: string } } } };
const GOOGLE_EVENTS = "/calendars/primary/events";

/**
 * Make the event with its video link. The provider emails the invitations. The meeting's own id
 * goes along, so sending the same request twice doesn't make two meetings.
 */
export async function createEvent(p: MeetingProvider, accessToken: string, m: NewMeeting): Promise<{ externalId: string; joinUrl: string }> {
  try {
    if (p === "microsoft") {
      const e = await call<{ id: string; onlineMeeting?: { joinUrl?: string } | null }>(p, accessToken, "POST", "/me/events", {
        subject: m.title,
        body: { contentType: "text", content: m.description ?? "" },
        start: { dateTime: m.starts_at.replace(/Z$/, ""), timeZone: "UTC" },
        end: { dateTime: m.ends_at.replace(/Z$/, ""), timeZone: "UTC" },
        attendees: m.attendees.map((a) => ({ type: "required", emailAddress: { address: a.email, name: a.name } })),
        isOnlineMeeting: true,
        onlineMeetingProvider: "teamsForBusiness",
        transactionId: m.id,
      });
      if (e.onlineMeeting?.joinUrl) return { externalId: e.id, joinUrl: e.onlineMeeting.joinUrl };
      await cancelEvent(p, accessToken, e.id);
      throw new MeetingError("Microsoft made the event without a Teams link, so it was removed. Check that this account has Teams.");
    }
    const id = m.id.replaceAll("-", "");
    let e: GoogleEvent;
    try {
      e = await call<GoogleEvent>(p, accessToken, "POST", `${GOOGLE_EVENTS}?conferenceDataVersion=1&sendUpdates=all`, {
        id,
        summary: m.title,
        description: m.description ?? undefined,
        start: { dateTime: m.starts_at },
        end: { dateTime: m.ends_at },
        attendees: m.attendees.map((a) => ({ email: a.email, displayName: a.name })),
        conferenceData: { createRequest: { requestId: m.id, conferenceSolutionKey: { type: "hangoutsMeet" } } },
      });
    } catch (err) {
      if (!(err instanceof HttpError && err.status === 409)) throw err;
      e = await call<GoogleEvent>(p, accessToken, "GET", `${GOOGLE_EVENTS}/${id}`); // made by an earlier try
    }
    // Google adds the Meet link a moment after the event.
    for (let i = 0; !e.hangoutLink && i < 5 && e.conferenceData?.createRequest?.status?.statusCode !== "failure"; i++) {
      await new Promise((r) => setTimeout(r, 600));
      e = await call<GoogleEvent>(p, accessToken, "GET", `${GOOGLE_EVENTS}/${id}`);
    }
    if (e.hangoutLink) return { externalId: e.id, joinUrl: e.hangoutLink };
    await cancelEvent(p, accessToken, id);
    throw new MeetingError("Google made the event without a Meet link, so it was removed. Try again.");
  } catch (e) {
    throw readable(p, e);
  }
}

/** Cancel the event and tell its guests. One that's already gone counts as cancelled. */
export async function cancelEvent(p: MeetingProvider, accessToken: string, externalId: string): Promise<void> {
  const id = encodeURIComponent(externalId);
  try {
    if (p === "google") await call(p, accessToken, "DELETE", `${GOOGLE_EVENTS}/${id}?sendUpdates=all`);
    else await call(p, accessToken, "POST", `/me/events/${id}/cancel`, { comment: "Cancelled in Workloop" });
  } catch (e) {
    if (e instanceof HttpError && (e.status === 404 || e.status === 410)) return;
    throw readable(p, e);
  }
}

/** Google can take back the permission right away; Microsoft has no call for it. Best effort. */
export async function revoke(p: MeetingProvider, tokens: Tokens): Promise<void> {
  if (p !== "google") return;
  await fetch(fake(p) ? `${fake(p)}/revoke` : "https://oauth2.googleapis.com/revoke", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token: tokens.refresh_token }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => {});
}

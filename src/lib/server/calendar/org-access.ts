import "server-only";
import { createSign } from "node:crypto";
import { GOOGLE_READ_SCOPE, MeetingError, fake, login, type AppCredentials } from "./providers";
import type { ServiceAccount } from "./store";

/**
 * Company-wide access (WL-58): read every member's calendar without each of them connecting.
 *  - Microsoft 365: the admin approves the app for the company (admin consent) with the
 *    application permission Calendars.Read; Workloop then gets app-only tokens.
 *  - Google Workspace: a service account with domain-wide delegation for calendar.events.readonly;
 *    Workloop gets a token per member by naming them in a signed request.
 * Tokens are kept in memory only, until they run out.
 */
const cache = new Map<string, { token: string; until: number }>();

async function cached(key: string, get: () => Promise<{ token: string; expiresIn: number }>): Promise<string> {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now() + 60_000) return hit.token;
  const t = await get();
  cache.set(key, { token: t.token, until: Date.now() + t.expiresIn * 1000 });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return t.token;
}

async function tokenCall(url: string, form: Record<string, string>, company: string): Promise<{ access_token: string; expires_in?: number }> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch {
    throw new MeetingError(`Couldn't reach ${company}. Try again in a minute.`);
  }
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (res.ok && json.access_token) return { access_token: json.access_token, expires_in: json.expires_in };
  if (company === "Google" && (json.error === "unauthorized_client" || json.error === "access_denied")) {
    throw new MeetingError(
      "Google refused the service account for this person. Check domain-wide delegation for calendar.events.readonly in the Google Admin console.",
    );
  }
  if (json.error === "invalid_client") throw new MeetingError(`${company} refused Workloop's client ID or secret. Check Settings › Meetings.`);
  throw new MeetingError(`${company} didn't give company-wide access (${json.error ?? res.status}).`);
}

/** Where an admin approves Workloop for the whole company at Microsoft. */
export function microsoftConsentUrl(app: AppCredentials, o: { redirectUri: string; state: string }): string {
  const u = new URL(`https://login.microsoftonline.com/${encodeURIComponent(app.tenantId ?? "organizations")}/v2.0/adminconsent`);
  u.searchParams.set("client_id", app.clientId);
  u.searchParams.set("redirect_uri", o.redirectUri);
  u.searchParams.set("state", o.state);
  u.searchParams.set("scope", "https://graph.microsoft.com/.default");
  return u.toString();
}

/** An app-only Microsoft Graph token for the company (needs a tenant ID and the admin's approval). */
export function microsoftAppToken(app: AppCredentials): Promise<string> {
  if (!app.tenantId) throw new MeetingError("Company-wide access needs the Directory (tenant) ID. Add it in Settings › Meetings.");
  const url = fake("microsoft") ? `${fake("microsoft")}/token` : `${login(app.tenantId)}/token`;
  return cached(`ms:${app.tenantId}:${app.clientId}`, async () => {
    const t = await tokenCall(
      url,
      { client_id: app.clientId, client_secret: app.clientSecret, grant_type: "client_credentials", scope: "https://graph.microsoft.com/.default" },
      "Microsoft",
    );
    return { token: t.access_token, expiresIn: t.expires_in ?? 3600 };
  });
}

/** The application permissions an app-only token carries. */
export function tokenRoles(token: string): string[] {
  try {
    const c = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString("utf8")) as { roles?: string[] };
    return c.roles ?? [];
  } catch {
    return [];
  }
}

/** Check the admin's approval went through: the token must carry a calendar permission. */
export async function checkMicrosoftOrg(app: AppCredentials): Promise<void> {
  cache.delete(`ms:${app.tenantId}:${app.clientId}`);
  const roles = tokenRoles(await microsoftAppToken(app));
  if (!roles.includes("Calendars.Read") && !roles.includes("Calendars.ReadWrite")) {
    throw new MeetingError(
      "Microsoft hasn't given Workloop the Calendars.Read application permission yet. Add it under API permissions, grant admin consent, and try again.",
    );
  }
}

/** Reads a pasted service account key; only the two fields Workloop uses are kept. */
export function parseServiceAccount(json: string): ServiceAccount {
  let k: { type?: string; client_email?: string; private_key?: string };
  try {
    k = JSON.parse(json) as typeof k;
  } catch {
    throw new MeetingError("That isn't a service account key. Paste the whole JSON file Google gave you.");
  }
  if (k.type !== "service_account" || !k.client_email?.endsWith(".gserviceaccount.com") || !k.private_key?.includes("PRIVATE KEY")) {
    throw new MeetingError("That isn't a service account key. Paste the whole JSON file Google gave you.");
  }
  return { client_email: k.client_email, private_key: k.private_key };
}

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");

/** A Google token to read one member's calendar, through the service account (domain-wide delegation). */
export function googleDelegatedToken(sa: ServiceAccount, email: string): Promise<string> {
  const url = fake("google") ? `${fake("google")}/token` : "https://oauth2.googleapis.com/token";
  return cached(`g:${sa.client_email}:${email.toLowerCase()}`, async () => {
    const now = Math.floor(Date.now() / 1000);
    const body = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: sa.client_email, sub: email, scope: GOOGLE_READ_SCOPE, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
    let signature: string;
    try {
      signature = createSign("RSA-SHA256").update(body).sign(sa.private_key, "base64url");
    } catch {
      throw new MeetingError("The saved service account key can't sign. Paste the key again in Settings › Meetings.");
    }
    const t = await tokenCall(url, { grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${body}.${signature}` }, "Google");
    return { token: t.access_token, expiresIn: t.expires_in ?? 3600 };
  });
}

export function forgetOrgTokens() {
  cache.clear();
}

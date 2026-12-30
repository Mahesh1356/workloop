import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { createHash, randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { requestOrigin } from "./app-url";
import { testHooksOn } from "./env";
import { hashToken, safeEqual } from "./tokens";
import { createServiceClient } from "./supabase";
import { pinnedRequest } from "./pinned-fetch";

/**
 * "Sign in with Workloop" for AI apps (OAuth 2.1 authorization server), so
 * Claude and ChatGPT on the web, and other MCP clients, can connect to the AI
 * connection at /api/mcp without a pasted token. It follows the MCP
 * authorization spec (2025-11-25): protected resource metadata (RFC 9728),
 * authorization server metadata (RFC 8414), client ID metadata documents and
 * dynamic client registration (RFC 7591), PKCE with S256 only, resource
 * indicators (RFC 8707) and the iss parameter on every redirect (RFC 9207).
 * Codes and tokens are random strings; only their hashes are stored.
 */

export const OAUTH_SCOPES = ["read", "write", "delete"] as const;
export type OAuthScope = (typeof OAUTH_SCOPES)[number];

export const ACCESS_PREFIX = "wl_oat_";
export const REFRESH_PREFIX = "wl_ort_";
const CODE_PREFIX = "wl_oac_";
const CLIENT_PREFIX = "wl_client_";
const SECRET_PREFIX = "wl_ocs_";

export const ACCESS_TTL_SECONDS = 60 * 60;
export const REFRESH_TTL_SECONDS = 60 * 24 * 60 * 60;
const CIMD_CACHE_MS = 24 * 60 * 60 * 1000;

/** The address this request came in on. The issuer and the MCP resource both live here. */
export function oauthBase(req: NextRequest | Request): string {
  return requestOrigin(req) ?? new URL(req.url).origin;
}
export const issuerFor = (req: NextRequest | Request) => oauthBase(req);
export const resourceFor = (req: NextRequest | Request) => `${oauthBase(req)}/api/mcp`;
export const resourceMetadataUrl = (req: NextRequest | Request) => `${oauthBase(req)}/.well-known/oauth-protected-resource/api/mcp`;

/** The 401 challenge /api/mcp sends when a request has no valid token, so AI apps can find the sign-in. */
export function mcpChallenge(req: NextRequest | Request, error?: "invalid_token"): string {
  return `Bearer resource_metadata="${resourceMetadataUrl(req)}", scope="${OAUTH_SCOPES.join(" ")}"${error ? `, error="${error}"` : ""}`;
}

export function protectedResourceMetadata(req: NextRequest | Request) {
  const base = oauthBase(req);
  return {
    resource: resourceFor(req),
    authorization_servers: [issuerFor(req)],
    scopes_supported: [...OAUTH_SCOPES],
    bearer_methods_supported: ["header"],
    resource_name: "Workloop",
    resource_documentation: `${base}/settings/ai`,
  };
}

export function authorizationServerMetadata(req: NextRequest | Request) {
  const base = oauthBase(req);
  return {
    issuer: issuerFor(req),
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/api/oauth/token`,
    registration_endpoint: `${base}/api/oauth/register`,
    revocation_endpoint: `${base}/api/oauth/revoke`,
    scopes_supported: [...OAUTH_SCOPES, "offline_access"],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    revocation_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    code_challenge_methods_supported: ["S256"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    service_documentation: `${base}/settings/ai`,
  };
}

/* ----------------------------------------------------------------------------
 * Errors
 * ------------------------------------------------------------------------- */

/** An OAuth error answer: { error, error_description } with the right status. */
export class OAuthError extends Error {
  constructor(public readonly code: string, message: string, public readonly status = 400) {
    super(message);
  }
}

/* ----------------------------------------------------------------------------
 * Redirect addresses
 * ------------------------------------------------------------------------- */

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Schemes a page or another site could abuse. Anything else that isn't http(s)
 * is a native app's own scheme (RFC 8252 §7.1), such as cursor://.
 */
const BLOCKED_SCHEMES = new Set(["javascript:", "data:", "file:", "vbscript:", "blob:", "about:", "ftp:", "ws:", "wss:", "mailto:", "tel:", "chrome:", "intent:"]);

/**
 * https; http on this computer (native apps such as Claude Code); or an app's
 * own scheme like cursor:// (RFC 8252 §7.1). No fragments.
 */
export function validRedirectUri(v: string): boolean {
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return false;
  }
  if (u.hash || u.username || u.password) return false;
  if (u.protocol === "https:") return true;
  if (u.protocol === "http:") return LOOPBACK.has(u.hostname);
  return /^[a-z][a-z0-9+.-]*:$/.test(u.protocol) && !BLOCKED_SCHEMES.has(u.protocol) && !!u.host;
}

/**
 * Exact match, except that a loopback address may use any port (RFC 8252 §7.3):
 * Claude Code registers http://localhost/callback and comes back on a new port each time.
 */
export function redirectMatches(registered: string[], asked: string): boolean {
  if (registered.includes(asked)) return true;
  let a: URL;
  try {
    a = new URL(asked);
  } catch {
    return false;
  }
  if (a.protocol !== "http:" || !LOOPBACK.has(a.hostname)) return false;
  return registered.some((r) => {
    try {
      const u = new URL(r);
      return u.protocol === "http:" && u.hostname === a.hostname && u.pathname === a.pathname && u.search === a.search;
    } catch {
      return false;
    }
  });
}

/** A return address on this computer: localhost, or an app's own scheme like cursor://. */
export const isLoopback = (uri: string) => {
  try {
    const u = new URL(uri);
    return u.protocol !== "https:" && (u.protocol !== "http:" || LOOPBACK.has(u.hostname));
  } catch {
    return false;
  }
};

/** How to show a return address on the consent screen: the host, or scheme and host for an app's own scheme. */
export function redirectLabel(uri: string): string {
  const u = new URL(uri);
  return u.protocol === "https:" || u.protocol === "http:" ? u.host : `${u.protocol}//${u.host}`;
}

/* ----------------------------------------------------------------------------
 * Clients
 * ------------------------------------------------------------------------- */

export type OAuthClient = {
  id: string;
  client_id: string;
  kind: "dcr" | "cimd";
  client_name: string;
  client_uri: string | null;
  redirect_uris: string[];
  token_endpoint_auth_method: "none" | "client_secret_post" | "client_secret_basic";
  secret_hash: string | null;
};

const CLIENT_COLS = "id,client_id,kind,client_name,client_uri,redirect_uris,token_endpoint_auth_method,secret_hash,metadata_fetched_at";

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "");

/** Local test servers may serve client metadata over http on this computer (never in production). */
const allowLocalClients = () => testHooksOn() && process.env.WORKLOOP_OAUTH_ALLOW_LOCAL_CLIENTS === "1";

function privateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number) as [number, number];
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19));
  }
  const v = ip.toLowerCase();
  if (v === "::" || v === "::1") return true;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v);
  if (mapped) return privateAddress(mapped[1]!);
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(v);
}

/**
 * Fetch a client ID metadata document. The client_id is an https address we
 * didn't choose, so: https only, a path, no private network addresses, no
 * redirects, 5 seconds and 64 KB at most.
 */
async function fetchClientMetadata(clientId: string): Promise<Record<string, unknown>> {
  let u: URL;
  try {
    u = new URL(clientId);
  } catch {
    throw new OAuthError("invalid_client", "The app's client_id is not a valid address");
  }
  const local = allowLocalClients();
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) throw new OAuthError("invalid_client", "The app's client_id must be an https address");
  if (u.pathname === "/" || u.hash || u.username || u.password) throw new OAuthError("invalid_client", "The app's client_id must be an https address with a path");
  let addresses: string[] | null = null;
  if (!local) {
    const host = u.hostname.replace(/^\[|\]$/g, "");
    if (isIP(host)) throw new OAuthError("invalid_client", "The app's client_id must use a domain name");
    let addrs: { address: string }[];
    try {
      addrs = await lookup(host, { all: true });
    } catch {
      throw new OAuthError("invalid_client", "Couldn't find the app's address");
    }
    if (!addrs.length || addrs.some((a) => privateAddress(a.address))) throw new OAuthError("invalid_client", "The app's client_id points to a private network");
    addresses = addrs.map((a) => a.address);
  }
  let status: number;
  let text: string;
  try {
    if (addresses) {
      // Connect to the validated addresses only; fetch would resolve the name
      // again and a rebinding domain could answer private the second time (WL-64).
      const r = await pinnedRequest(u, addresses, { headers: { accept: "application/json" }, timeoutMs: 5000, maxBytes: 64 * 1024 + 1 });
      status = r.status;
      text = r.text;
      if (r.truncated) throw new OAuthError("invalid_client", "The app's details are too large");
    } else {
      const res = await fetch(u, { redirect: "error", signal: AbortSignal.timeout(5000), headers: { accept: "application/json" }, cache: "no-store" });
      status = res.status;
      text = await res.text();
      if (text.length > 64 * 1024) throw new OAuthError("invalid_client", "The app's details are too large");
    }
  } catch (e) {
    if (e instanceof OAuthError) throw e;
    throw new OAuthError("invalid_client", "Couldn't load the app's details from its client_id address");
  }
  if (status < 200 || status >= 300) throw new OAuthError("invalid_client", `The app's client_id address answered ${status}`);
  try {
    const doc = JSON.parse(text);
    if (!doc || typeof doc !== "object" || Array.isArray(doc)) throw new Error("not an object");
    return doc as Record<string, unknown>;
  } catch {
    throw new OAuthError("invalid_client", "The app's details are not valid JSON");
  }
}

/** Check a client ID metadata document and turn it into our row. */
export function parseClientMetadata(clientId: string, doc: Record<string, unknown>) {
  if (doc.client_id !== clientId) throw new OAuthError("invalid_client", "The app's details don't match its client_id");
  const uris = Array.isArray(doc.redirect_uris) ? doc.redirect_uris.filter((x): x is string => typeof x === "string") : [];
  if (!uris.length || uris.length > 10 || !uris.every(validRedirectUri)) throw new OAuthError("invalid_client", "The app's details have no usable redirect_uris");
  // We accept the app as a public client (PKCE protects the code). An app that
  // can also prove itself with a signed key (private_key_jwt) still works this way.
  const method = typeof doc.token_endpoint_auth_method === "string" ? doc.token_endpoint_auth_method : "none";
  if (!["none", "private_key_jwt"].includes(method)) throw new OAuthError("invalid_client", "The app wants a client secret, which a client_id address can't have");
  const host = new URL(clientId).hostname;
  const clientUri = clean(doc.client_uri, 500);
  return {
    client_id: clientId,
    kind: "cimd" as const,
    client_name: clean(doc.client_name, 100) || host,
    client_uri: clientUri && /^https:\/\//.test(clientUri) ? clientUri : null,
    redirect_uris: uris,
    token_endpoint_auth_method: "none" as const,
    secret_hash: null,
  };
}

/** Find an app by its client_id: a registered one, or one identified by its metadata address (cached for a day). */
export async function findClient(clientId: string): Promise<OAuthClient> {
  if (!clientId || clientId.length > 500) throw new OAuthError("invalid_client", "Unknown app (client_id)");
  const svc = createServiceClient();
  const { data } = await svc.from("oauth_clients").select(CLIENT_COLS).eq("client_id", clientId).maybeSingle();
  const row = data as (OAuthClient & { metadata_fetched_at: string | null }) | null;
  const isUrl = /^https?:\/\//i.test(clientId);
  if (!isUrl) {
    if (!row || row.kind !== "dcr") throw new OAuthError("invalid_client", "Unknown app (client_id). Remove and add Workloop again in the app.");
    return row;
  }
  if (row && row.kind === "cimd" && row.metadata_fetched_at && Date.now() - Date.parse(row.metadata_fetched_at) < CIMD_CACHE_MS) return row;
  const parsed = parseClientMetadata(clientId, await fetchClientMetadata(clientId));
  const { data: saved, error } = await svc
    .from("oauth_clients")
    .upsert({ ...parsed, metadata_fetched_at: new Date().toISOString() }, { onConflict: "client_id" })
    .select(CLIENT_COLS)
    .single();
  if (error || !saved) throw new OAuthError("server_error", "Couldn't save the app's details", 500);
  return saved as OAuthClient;
}

/** Dynamic client registration (RFC 7591). Anyone may register; nothing happens until a person presses Allow. */
export async function registerClient(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new OAuthError("invalid_client_metadata", "Send the app's details as a JSON object");
  const b = body as Record<string, unknown>;
  const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.filter((x): x is string => typeof x === "string") : [];
  if (!uris.length || uris.length > 10) throw new OAuthError("invalid_redirect_uri", "Give 1 to 10 redirect_uris");
  const bad = uris.find((x) => !validRedirectUri(x));
  if (bad) throw new OAuthError("invalid_redirect_uri", "redirect_uris must be https addresses, or http on localhost");
  const method = (typeof b.token_endpoint_auth_method === "string" ? b.token_endpoint_auth_method : "none") as OAuthClient["token_endpoint_auth_method"];
  if (!["none", "client_secret_post", "client_secret_basic"].includes(method)) {
    throw new OAuthError("invalid_client_metadata", "token_endpoint_auth_method must be none, client_secret_post or client_secret_basic");
  }
  const grants = Array.isArray(b.grant_types) ? b.grant_types : ["authorization_code"];
  if (grants.some((g) => g !== "authorization_code" && g !== "refresh_token")) {
    throw new OAuthError("invalid_client_metadata", "Only the authorization_code and refresh_token grants are supported");
  }
  const responses = Array.isArray(b.response_types) ? b.response_types : ["code"];
  if (responses.some((r) => r !== "code")) throw new OAuthError("invalid_client_metadata", "Only response_type code is supported");
  const clientUri = clean(b.client_uri, 500);
  const clientId = CLIENT_PREFIX + randomBytes(18).toString("base64url");
  const secret = method === "none" ? null : SECRET_PREFIX + randomBytes(32).toString("base64url");
  const name = clean(b.client_name, 100) || new URL(uris[0]!).hostname;
  const { error } = await createServiceClient().from("oauth_clients").insert({
    client_id: clientId,
    kind: "dcr",
    client_name: name,
    client_uri: clientUri && /^https:\/\//.test(clientUri) ? clientUri : null,
    redirect_uris: uris,
    token_endpoint_auth_method: method,
    secret_hash: secret ? hashToken(secret) : null,
  });
  if (error) throw new OAuthError("server_error", "Couldn't register the app", 500);
  return {
    client_id: clientId,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
    client_name: name,
    redirect_uris: uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: method,
  };
}

/* ----------------------------------------------------------------------------
 * Authorization requests
 * ------------------------------------------------------------------------- */

export type AuthorizeParams = {
  response_type?: string | null;
  client_id?: string | null;
  redirect_uri?: string | null;
  code_challenge?: string | null;
  code_challenge_method?: string | null;
  scope?: string | null;
  state?: string | null;
  resource?: string | null;
};

export type CheckedRequest = {
  client: OAuthClient;
  redirectUri: string;
  codeChallenge: string;
  scopes: OAuthScope[];
  state: string | null;
  resource: string;
};

/** Scopes an app asked for, read always included. Unknown scopes (offline_access, openid…) are ignored. */
export function parseScopes(scope: string | null | undefined): OAuthScope[] {
  const asked = new Set((scope ?? "").split(/\s+/).filter(Boolean));
  const out = new Set<OAuthScope>(["read"]);
  if (!scope) out.add("write");
  for (const s of OAUTH_SCOPES) if (asked.has(s)) out.add(s);
  return OAUTH_SCOPES.filter((s) => out.has(s));
}

/**
 * Two kinds of failure: before the redirect address is trusted, the person sees
 * an error page (never a redirect); after, errors go back to the app.
 */
export class RedirectableError extends Error {
  constructor(public readonly code: string, message: string, public readonly redirectUri: string, public readonly state: string | null) {
    super(message);
  }
}

/** The resource this request is for. Workloop has one: its own /api/mcp. */
function checkResource(req: NextRequest | Request, resource: string | null | undefined): string {
  const mine = resourceFor(req);
  if (!resource) return mine;
  const norm = resource.replace(/\/+$/, "");
  if (norm.toLowerCase() !== mine.toLowerCase()) throw new OAuthError("invalid_target", `This server only gives access to ${mine}`);
  return mine;
}

export async function checkAuthorizeRequest(req: NextRequest | Request, p: AuthorizeParams): Promise<CheckedRequest> {
  const client = await findClient(String(p.client_id ?? ""));
  const redirectUri = String(p.redirect_uri ?? "");
  if (!redirectUri) {
    if (client.redirect_uris.length !== 1 || isLoopback(client.redirect_uris[0]!)) throw new OAuthError("invalid_request", "The app didn't say where to return (redirect_uri)");
  }
  const target = redirectUri || client.redirect_uris[0]!;
  if (!redirectMatches(client.redirect_uris, target)) throw new OAuthError("invalid_request", "The app's return address (redirect_uri) isn't one it registered");
  const state = typeof p.state === "string" && p.state.length <= 2000 ? p.state : null;
  if (p.response_type !== "code") throw new RedirectableError("unsupported_response_type", "Only response_type=code is supported", target, state);
  const challenge = String(p.code_challenge ?? "");
  if (!challenge || p.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) {
    throw new RedirectableError("invalid_request", "PKCE with code_challenge_method=S256 is required", target, state);
  }
  let resource: string;
  try {
    resource = checkResource(req, p.resource);
  } catch (e) {
    throw new RedirectableError("invalid_target", (e as Error).message, target, state);
  }
  return { client, redirectUri: target, codeChallenge: challenge, scopes: parseScopes(p.scope), state, resource };
}

/** Where the app's browser goes after Allow or Deny. Always carries iss (RFC 9207). */
export function redirectWith(req: NextRequest | Request, uri: string, params: Record<string, string | null | undefined>): string {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, v);
  u.searchParams.set("iss", issuerFor(req));
  return u.toString();
}

/** Allow pressed: make the grant and a one-time code. Returns the redirect address. */
export async function approve(req: NextRequest | Request, userId: string, c: CheckedRequest, scopes: OAuthScope[]): Promise<string> {
  const code = CODE_PREFIX + randomBytes(32).toString("base64url");
  const granted = OAUTH_SCOPES.filter((s) => s === "read" || scopes.includes(s));
  const svc = createServiceClient();
  const { error } = await svc.rpc("oauth_grant_create", {
    p_user: userId,
    p_client: c.client.id,
    p_app_name: c.client.client_name,
    p_redirect_host: redirectLabel(c.redirectUri),
    p_scopes: granted,
    p_resource: c.resource,
    p_code_hash: hashToken(code),
    p_redirect_uri: c.redirectUri,
    p_code_challenge: c.codeChallenge,
  });
  if (error) throw new OAuthError("server_error", "Couldn't save the connection", 500);
  void svc.from("oauth_clients").update({ last_used_at: new Date().toISOString() }).eq("id", c.client.id).then(() => undefined);
  return redirectWith(req, c.redirectUri, { code, state: c.state });
}

/* ----------------------------------------------------------------------------
 * Token endpoint
 * ------------------------------------------------------------------------- */

/** Who the token request comes from: client_id plus a secret when the app registered one. */
async function authenticateClient(req: NextRequest | Request, form: URLSearchParams): Promise<OAuthClient> {
  let id = form.get("client_id") ?? "";
  let secret = form.get("client_secret");
  const basic = /^Basic\s+(.+)$/i.exec(req.headers.get("authorization") ?? "");
  if (basic) {
    const raw = Buffer.from(basic[1]!, "base64").toString("utf8");
    const i = raw.indexOf(":");
    if (i > 0) {
      id = decodeURIComponent(raw.slice(0, i));
      secret = decodeURIComponent(raw.slice(i + 1));
    }
  }
  if (!id) throw new OAuthError("invalid_client", "client_id is missing", 401);
  let client: OAuthClient;
  try {
    client = await findClient(id);
  } catch (e) {
    throw e instanceof OAuthError ? new OAuthError("invalid_client", e.message, 401) : e;
  }
  if (client.secret_hash) {
    if (!secret || !safeEqual(hashToken(secret), client.secret_hash)) throw new OAuthError("invalid_client", "The client secret is missing or wrong", 401);
  }
  return client;
}

const pkceOk = (verifier: string, challenge: string) =>
  /^[A-Za-z0-9._~-]{43,128}$/.test(verifier) && safeEqual(createHash("sha256").update(verifier).digest("base64url"), challenge);

type GrantRow = { id: string; client_id: string; scopes: OAuthScope[]; resource: string; revoked_at: string | null; user_id: string };

async function issueTokens(grant: GrantRow) {
  const access = ACCESS_PREFIX + randomBytes(32).toString("base64url");
  const refresh = REFRESH_PREFIX + randomBytes(32).toString("base64url");
  const now = Date.now();
  const { error } = await createServiceClient().from("oauth_tokens").insert([
    { token_hash: hashToken(access), grant_id: grant.id, kind: "access", expires_at: new Date(now + ACCESS_TTL_SECONDS * 1000).toISOString() },
    { token_hash: hashToken(refresh), grant_id: grant.id, kind: "refresh", expires_at: new Date(now + REFRESH_TTL_SECONDS * 1000).toISOString() },
  ]);
  if (error) throw new OAuthError("server_error", "Couldn't make the tokens", 500);
  return {
    access_token: access,
    token_type: "Bearer",
    expires_in: ACCESS_TTL_SECONDS,
    refresh_token: refresh,
    scope: grant.scopes.join(" "),
  };
}

export async function tokenRequest(req: NextRequest | Request, form: URLSearchParams) {
  const grantType = form.get("grant_type");
  if (grantType !== "authorization_code" && grantType !== "refresh_token") {
    throw new OAuthError("unsupported_grant_type", "grant_type must be authorization_code or refresh_token");
  }
  const client = await authenticateClient(req, form);
  const svc = createServiceClient();
  const resourceAsked = form.get("resource");

  if (grantType === "authorization_code") {
    const code = form.get("code") ?? "";
    const verifier = form.get("code_verifier") ?? "";
    if (!code || !verifier) throw new OAuthError("invalid_request", "code and code_verifier are required");
    // Take the code exactly once: mark it used in the same statement that reads it.
    const { data } = await svc
      .from("oauth_codes")
      .update({ used_at: new Date().toISOString() })
      .eq("code_hash", hashToken(code))
      .is("used_at", null)
      .gt("expires_at", new Date().toISOString())
      .select("grant_id,redirect_uri,code_challenge,resource")
      .maybeSingle();
    const row = data as { grant_id: string; redirect_uri: string; code_challenge: string; resource: string } | null;
    if (!row) throw new OAuthError("invalid_grant", "This code is not valid, was used already or has expired");
    const { data: g } = await svc.from("oauth_grants").select("id,client_id,scopes,resource,revoked_at,user_id").eq("id", row.grant_id).maybeSingle();
    const grant = g as GrantRow | null;
    if (!grant || grant.revoked_at) throw new OAuthError("invalid_grant", "This connection was removed");
    if (grant.client_id !== client.id) throw new OAuthError("invalid_grant", "This code was made for another app");
    const redirect = form.get("redirect_uri");
    if (redirect && redirect !== row.redirect_uri) throw new OAuthError("invalid_grant", "redirect_uri doesn't match the one used to sign in");
    if (!pkceOk(verifier, row.code_challenge)) throw new OAuthError("invalid_grant", "code_verifier doesn't match the code_challenge");
    if (resourceAsked && resourceAsked.replace(/\/+$/, "").toLowerCase() !== row.resource.toLowerCase()) {
      throw new OAuthError("invalid_target", "resource doesn't match the one used to sign in");
    }
    return issueTokens(grant);
  }

  const refresh = form.get("refresh_token") ?? "";
  if (!refresh.startsWith(REFRESH_PREFIX)) throw new OAuthError("invalid_grant", "This refresh token is not valid");
  // Rotate: the old refresh token works once.
  const { data } = await svc
    .from("oauth_tokens")
    .update({ used_at: new Date().toISOString() })
    .eq("token_hash", hashToken(refresh))
    .eq("kind", "refresh")
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .select("grant_id")
    .maybeSingle();
  const row = data as { grant_id: string } | null;
  if (!row) throw new OAuthError("invalid_grant", "This refresh token is not valid, was used already or has expired");
  const { data: g } = await svc.from("oauth_grants").select("id,client_id,scopes,resource,revoked_at,user_id").eq("id", row.grant_id).maybeSingle();
  const grant = g as GrantRow | null;
  if (!grant || grant.revoked_at) throw new OAuthError("invalid_grant", "This connection was removed");
  if (grant.client_id !== client.id) throw new OAuthError("invalid_grant", "This refresh token belongs to another app");
  if (resourceAsked && resourceAsked.replace(/\/+$/, "").toLowerCase() !== grant.resource.toLowerCase()) {
    throw new OAuthError("invalid_target", "resource doesn't match the one used to sign in");
  }
  // Asking for fewer scopes is allowed; asking for more needs a new sign-in.
  const askedScope = form.get("scope");
  const scopes = askedScope ? grant.scopes.filter((s) => s === "read" || askedScope.split(/\s+/).includes(s)) : grant.scopes;
  return issueTokens({ ...grant, scopes });
}

/** RFC 7009: an app hands back a token it no longer needs. The whole connection ends. Always answers 200. */
export async function revokeRequest(req: NextRequest | Request, form: URLSearchParams) {
  const client = await authenticateClient(req, form);
  const token = form.get("token") ?? "";
  if (!token.startsWith(ACCESS_PREFIX) && !token.startsWith(REFRESH_PREFIX)) return;
  const svc = createServiceClient();
  const { data } = await svc.from("oauth_tokens").select("grant_id").eq("token_hash", hashToken(token)).maybeSingle();
  const row = data as { grant_id: string } | null;
  if (!row) return;
  const { data: g } = await svc.from("oauth_grants").select("client_id").eq("id", row.grant_id).maybeSingle();
  if ((g as { client_id: string } | null)?.client_id !== client.id) return;
  await svc.rpc("oauth_grant_revoke_internal", { p_id: row.grant_id, p_reason: "app_revoked" });
}

/** CORS for the metadata, registration, token and revocation endpoints (browser-based MCP clients). */
export const OAUTH_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, content-type, mcp-protocol-version",
  "Access-Control-Max-Age": "86400",
};

/** Read an OAuth form body (application/x-www-form-urlencoded; JSON accepted too). */
export async function readForm(req: Request): Promise<URLSearchParams> {
  const type = req.headers.get("content-type") ?? "";
  const text = await req.text();
  if (text.length > 16_000) throw new OAuthError("invalid_request", "Request is too large");
  if (type.includes("application/json")) {
    try {
      const o = JSON.parse(text) as Record<string, unknown>;
      return new URLSearchParams(Object.entries(o).filter(([, v]) => typeof v === "string") as [string, string][]);
    } catch {
      throw new OAuthError("invalid_request", "Body must be form-encoded");
    }
  }
  return new URLSearchParams(text);
}

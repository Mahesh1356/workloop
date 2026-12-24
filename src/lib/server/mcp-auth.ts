import "server-only";
import { SignJWT } from "jose";
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import type { Database } from "@/lib/db/types";
import type { SessionUser, WorkspaceRole } from "@/lib/api/route";
import { env } from "./env";
import { hashToken } from "./tokens";
import { createServiceClient, type Db } from "./supabase";
import { ACCESS_PREFIX } from "./oauth";

/** Personal access tokens look like wl_pat_<43 random characters>. */
export const PAT_PREFIX = "wl_pat_";

export function newPat(): { token: string; hash: string; prefix: string } {
  const token = PAT_PREFIX + randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token), prefix: token.slice(0, PAT_PREFIX.length + 6) };
}

/** Who an AI-connection request acts as, with a database client that runs as them. */
export type McpScope = "read" | "write" | "delete";
export type McpAuth = {
  user: SessionUser;
  db: Db;
  readOnly: boolean;
  /** The personal token's id, or the connected app's id: rate limits count per one of these. */
  tokenId: string;
  scopes: McpScope[];
  /** A personal access token, or an app that signed in with Workloop (OAuth). */
  via: "token" | "app";
};

/** What a request needs: reads need "read", creating and changing need "write", deleting needs "delete". */
export function scopeFor(method: string): McpScope {
  return method === "GET" || method === "HEAD" ? "read" : method === "DELETE" ? "delete" : "write";
}

/** Why this token may not make a request with this method, or null when it may. */
export function refusal(auth: McpAuth, method: string): string | null {
  const need = scopeFor(method);
  if (need !== "read" && auth.readOnly) return "The AI connection is read-only in this workspace. An admin can change this in Settings › AI connection.";
  if (!auth.scopes.includes(need)) {
    if (auth.via === "app") {
      return `Workloop was connected to this app without the ${need === "delete" ? "Delete" : "Write"} permission. Remove the app in Workloop under Settings › Profile › Connected apps, then connect it again and tick ${need === "delete" ? "Delete" : "Write"}.`;
    }
    return need === "delete"
      ? "This token can't delete. Make a token with the Delete permission in Settings › Profile › AI connection."
      : "This token can only read. Make a token with the Write permission in Settings › Profile › AI connection.";
  }
  return null;
}

/**
 * Requests built inside /api/mcp carry their auth here. Only server code can
 * put a request in this map, so a browser or outside caller can never get
 * this path; every other request still signs in with its session cookie.
 */
const registry = new WeakMap<Request, McpAuth>();
export const mcpAuthFor = (req: Request) => registry.get(req);
export const attachMcpAuth = (req: Request, auth: McpAuth) => registry.set(req, auth);

export class McpAuthError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

type Resolved = {
  token_id: string;
  user_id: string;
  email: string;
  display_name: string;
  role: WorkspaceRole;
  last_used_at: string | null;
  allowed: boolean;
  read_only: boolean;
  require_mfa: boolean;
  scopes: McpScope[];
};

/** Check a bearer token and return who it acts as. Throws McpAuthError with a plain message. */
export async function resolvePat(authorization: string | null): Promise<McpAuth> {
  const m = /^Bearer\s+(\S+)$/i.exec(authorization ?? "");
  const token = m?.[1] ?? "";
  if (!token.startsWith(PAT_PREFIX) || token.length < PAT_PREFIX.length + 20) {
    throw new McpAuthError(401, "Send a Workloop access token as 'Authorization: Bearer wl_pat_…'. Make one in Workloop under Settings › Profile › AI connection.");
  }
  const svc = createServiceClient();
  const { data, error } = await svc.rpc("mcp_resolve_token", { p_hash: hashToken(token) });
  if (error) throw new McpAuthError(500, "Couldn't check the access token");
  const r = data as Resolved | null;
  if (!r) throw new McpAuthError(401, "This access token is not valid. It may have been revoked or the person turned off.");
  return finish(r, "token");
}

/**
 * An app that signed in with Workloop sends a short-lived wl_oat_ token. It must
 * have been made for this server's /api/mcp (its audience, RFC 8707).
 */
export async function resolveAppToken(token: string, resource: string): Promise<McpAuth> {
  const svc = createServiceClient();
  const { data, error } = await svc.rpc("mcp_resolve_app_token", { p_hash: hashToken(token) });
  if (error) throw new McpAuthError(500, "Couldn't check the access token");
  const r = data as (Resolved & { resource: string }) | null;
  if (!r) throw new McpAuthError(401, "This access token is not valid or has expired. The app should refresh it or sign in again.");
  if (r.resource.toLowerCase() !== resource.toLowerCase()) throw new McpAuthError(401, "This access token was made for another server.");
  return finish(r, "app");
}

/** Either kind of token in an Authorization header. */
export async function resolveBearer(authorization: string | null, resource: string): Promise<McpAuth> {
  const m = /^Bearer\s+(\S+)$/i.exec(authorization ?? "");
  const token = m?.[1] ?? "";
  if (token.startsWith(ACCESS_PREFIX) && token.length > ACCESS_PREFIX.length + 20) return resolveAppToken(token, resource);
  return resolvePat(authorization);
}

async function finish(r: Resolved, via: McpAuth["via"]): Promise<McpAuth> {
  const svc = createServiceClient();
  if (!r.allowed) throw new McpAuthError(403, "The AI connection is turned off for you in this workspace. Ask a workspace admin.");
  if (r.require_mfa) {
    const { data: f } = await svc.auth.admin.mfa.listFactors({ userId: r.user_id });
    if (!f?.factors?.some((x) => x.status === "verified")) {
      throw new McpAuthError(403, "This workspace requires two-step sign-in. Set it up in Workloop first, then the token works again.");
    }
  }
  if (!env.supabaseJwtSecret) {
    throw new McpAuthError(503, "The AI connection needs SUPABASE_JWT_SECRET on the server (see the README).");
  }
  // Record use at most every 5 minutes, so the table stays quiet.
  if (!r.last_used_at || Date.now() - Date.parse(r.last_used_at) > 5 * 60_000) {
    const table = via === "app" ? "oauth_grants" : "personal_access_tokens";
    void svc.from(table).update({ last_used_at: new Date().toISOString() }).eq("id", r.token_id).then(() => undefined);
  }
  const db = await dbAs(r.user_id);
  return {
    tokenId: r.token_id,
    readOnly: r.read_only,
    scopes: r.scopes ?? ["read"],
    via,
    db,
    user: { id: r.user_id, email: r.email, role: r.role, displayName: r.display_name, aal: "aal2", hasMfa: r.require_mfa },
  };
}

/**
 * A database client that acts as one person for two minutes: a JWT signed
 * with the project's JWT secret, so row level security applies exactly as in
 * the app. It carries no wl_kind claim (those are the live-doc passes).
 */
export async function dbAs(userId: string): Promise<Db> {
  const now = Math.floor(Date.now() / 1000);
  const jwt = await new SignJWT({ role: "authenticated", aud: "authenticated", aal: "aal1", wl_via: "mcp" })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(userId)
    .setIssuedAt(now)
    .setExpirationTime(now + 120)
    .sign(new TextEncoder().encode(env.supabaseJwtSecret!));
  return createClient<Database>(env.supabaseUrl!, env.supabaseKey!, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

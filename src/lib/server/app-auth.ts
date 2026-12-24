import "server-only";
import { createClient, type Session } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { env } from "./env";
import type { Db } from "./supabase";

/**
 * Phone app sign-in. The app signs in through /api/v1/auth/app/* and gets the
 * Supabase session tokens for its own auth session: a short access token (1
 * hour by default) and a refresh token that Supabase rotates on every use. The
 * app sends the access token as `Authorization: Bearer <token>` on /api/v1;
 * each such call is checked against the phone's row in app_sessions, so
 * removing a phone ends it at once.
 */

/** The oldest app version this server works with. Raise it when the server drops something old apps rely on. */
export const MIN_APP_VERSION = "0.1.0";

export function minAppVersion(): string {
  const v = process.env.MOBILE_MIN_APP_VERSION?.trim();
  return v && /^\d+\.\d+\.\d+$/.test(v) ? v : MIN_APP_VERSION;
}

/** The bearer token on a request, or null. Personal access tokens (wl_pat_) are returned too, so the caller can refuse them clearly. */
export function bearerToken(req: Request): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "");
  return m?.[1] ?? null;
}

type Claims = { sub?: string; exp?: number; session_id?: string; aal?: string };

/** The payload of a JWT, without checking it (the API checks it through Supabase before trusting it). */
export function jwtClaims(token: string): Claims | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const json = JSON.parse(Buffer.from(parts[1]!, "base64url").toString("utf8")) as unknown;
    return json && typeof json === "object" ? (json as Claims) : null;
  } catch {
    return null;
  }
}

/** Does this look like an access token Supabase issued (a JWT with a subject and an auth session)? */
export function looksLikeAppToken(token: string): boolean {
  const c = jwtClaims(token);
  return !!c && typeof c.sub === "string" && typeof c.session_id === "string" && typeof c.exp === "number";
}

/** A tiny in-memory store holding one session, so auth calls (claims, two-step) work like with cookies. */
function memoryStorage(initial: Record<string, string>) {
  const m = new Map(Object.entries(initial));
  return {
    isServer: true,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

const STORAGE_KEY = "wl-app";

/**
 * A Supabase client that acts as the person behind a phone's access token, so
 * every query passes through row level security exactly like the web's cookie
 * session. It never refreshes by itself: the app refreshes through
 * /api/v1/auth/app/refresh.
 */
export function createBearerClient(accessToken: string): Db {
  const c = jwtClaims(accessToken) ?? {};
  const session = {
    access_token: accessToken,
    refresh_token: "",
    token_type: "bearer",
    expires_at: c.exp ?? 0,
    expires_in: Math.max(0, (c.exp ?? 0) - Math.floor(Date.now() / 1000)),
    user: { id: c.sub ?? "" },
  };
  return createClient<Database>(env.supabaseUrl!, env.supabaseKey!, {
    auth: {
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: STORAGE_KEY,
      storage: memoryStorage({ [STORAGE_KEY]: JSON.stringify(session) }),
    },
  });
}

export type AppTokens = {
  tokenType: "bearer";
  accessToken: string;
  refreshToken: string;
  /** When the access token stops working (ISO time). Refresh a minute or so before. */
  expiresAt: string;
  expiresIn: number;
};

export function tokensOf(s: Pick<Session, "access_token" | "refresh_token" | "expires_at" | "expires_in">): AppTokens {
  const exp = s.expires_at ?? jwtClaims(s.access_token)?.exp ?? Math.floor(Date.now() / 1000) + (s.expires_in ?? 3600);
  return {
    tokenType: "bearer",
    accessToken: s.access_token,
    refreshToken: s.refresh_token,
    expiresAt: new Date(exp * 1000).toISOString(),
    expiresIn: Math.max(0, exp - Math.floor(Date.now() / 1000)),
  };
}

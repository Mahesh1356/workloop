import "server-only";
import { SignJWT } from "jose";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "./env";

/** A long random token for invites and public doc links; only its hash is stored. */
export function newToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** HMAC with the per-deploy WORKLOOP_SECRET (signs short-lived values; never stored data). */
export function sign(value: string): string {
  return createHmac("sha256", env.workloopSecret!).update(value).digest("base64url");
}

export const DOC_TOKEN_TTL_SECONDS = 5 * 60;

/**
 * A 5-minute pass for live editing on one page. It is signed with the
 * project's JWT secret so Supabase Realtime accepts it, but it carries
 * wl_kind=doc: every table policy refuses it (app.uid() returns null) and the
 * Realtime policy lets it join only the channel "doc:<docId>".
 */
export async function signDocToken(userId: string, docId: string): Promise<{ token: string; expiresAt: string }> {
  const secret = env.supabaseJwtSecret;
  if (!secret) throw new Error("SUPABASE_JWT_SECRET is not set; live editing is unavailable");
  const now = Math.floor(Date.now() / 1000);
  const exp = now + DOC_TOKEN_TTL_SECONDS;
  const token = await new SignJWT({ role: "authenticated", wl_kind: "doc", wl_doc: docId, aud: "authenticated" })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(userId)
    .setIssuedAt(now)
    .setExpirationTime(exp)
    .sign(new TextEncoder().encode(secret));
  return { token, expiresAt: new Date(exp * 1000).toISOString() };
}

export const NOTIF_TOKEN_TTL_SECONDS = 10 * 60;

/**
 * A 10-minute pass for live notifications. Like the doc token it carries a
 * wl_kind claim (here "notif"), so every table policy refuses it; the Realtime
 * policy lets it read only the private topic "user:<sub>".
 */
export async function signNotifToken(userId: string): Promise<{ token: string; expiresAt: string }> {
  const secret = env.supabaseJwtSecret;
  if (!secret) throw new Error("SUPABASE_JWT_SECRET is not set; live notifications are unavailable");
  const now = Math.floor(Date.now() / 1000);
  const exp = now + NOTIF_TOKEN_TTL_SECONDS;
  const token = await new SignJWT({ role: "authenticated", wl_kind: "notif", aud: "authenticated" })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(userId)
    .setIssuedAt(now)
    .setExpirationTime(exp)
    .sign(new TextEncoder().encode(secret));
  return { token, expiresAt: new Date(exp * 1000).toISOString() };
}

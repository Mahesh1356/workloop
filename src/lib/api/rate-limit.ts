import "server-only";
import type { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import type { Db } from "@/lib/server/supabase";
import { ApiError } from "./errors";

/** Starting values from the spec. Counters live in Postgres (public.rate_limit_hits). */
export const LIMITS = {
  signin: { limit: 5, window: 15 * 60 },
  mfa: { limit: 5, window: 5 * 60 },
  api: { limit: 300, window: 60 },
  invite: { limit: 50, window: 60 * 60 },
  invite_email: { limit: 10, window: 60 * 60 },
  file_preview: { limit: 30, window: 60 },
  public_doc: { limit: 60, window: 60 },
  upload: { limit: 30, window: 60 * 60 },
  setup: { limit: 10, window: 15 * 60 },
  /** GitHub webhooks: per caller IP before the signature check, then per connection. */
  webhook: { limit: 300, window: 60 },
  /** Form responses: per form, per signed-in person or per address for public visitors. */
  form_submit: { limit: 10, window: 10 * 60 },
  /** AI connection: every tool call, per access token. */
  mcp: { limit: 120, window: 60 },
  /** AI apps signing in with Workloop: app registrations and token requests, per address. */
  oauth_register: { limit: 20, window: 60 * 60 },
  oauth_token: { limit: 60, window: 60 },
} as const;
export type LimitName = keyof typeof LIMITS;

export function hashKey(v: string): string {
  return createHash("sha256").update(v).digest("hex").slice(0, 32);
}

export function clientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return req.headers.get("x-real-ip") ?? "0.0.0.0";
}

export async function checkRateLimit(db: Db, name: LimitName, subject: string): Promise<void> {
  if (process.env.WORKLOOP_DISABLE_RATE_LIMITS === "1") return;
  const { limit, window } = LIMITS[name];
  const { data, error } = await db.rpc("hit_rate_limit", {
    p_key: `${name}:${hashKey(subject)}`,
    p_limit: limit,
    p_window_seconds: window,
  });
  if (error) {
    // Fail open on limiter errors, but log them.
    console.error("[workloop] rate limit check failed", error.message);
    return;
  }
  if (data === false) {
    throw new ApiError("rate_limited", "Too many attempts. Please wait a few minutes and try again.");
  }
}

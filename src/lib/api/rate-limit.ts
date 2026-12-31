import "server-only";
import type { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { createServiceClient, type Db } from "@/lib/server/supabase";
import { ApiError } from "./errors";

/** Starting values from the spec. Counters live in Postgres (public.rate_limit_hits). */
export const LIMITS = {
  signin: { limit: 5, window: 15 * 60 },
  mfa: { limit: 5, window: 5 * 60 },
  /** Forgot password with a recovery code: per address and per email (WL-74). */
  recover: { limit: 5, window: 15 * 60 },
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

/**
 * The caller's IP for rate-limit buckets. Forwarded headers are only trusted
 * behind a known proxy: Vercel (VERCEL=1, which sets them itself) or a
 * self-hosted reverse proxy the operator vouches for with
 * WORKLOOP_TRUST_PROXY=1. Direct deployments get one shared bucket rather
 * than a spoofable per-request value (WL-63).
 */
export function clientIp(req: NextRequest): string {
  const trusted = process.env.VERCEL === "1" || process.env.WORKLOOP_TRUST_PROXY === "1";
  if (!trusted) return "direct";
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return req.headers.get("x-real-ip") ?? "0.0.0.0";
}

/** Buckets that guard sign-in: a limiter DB error must not remove brute-force protection. */
const FAIL_CLOSED: ReadonlySet<LimitName> = new Set(["signin", "mfa", "setup", "oauth_token", "oauth_register"]);

export async function checkRateLimit(_db: Db, name: LimitName, subject: string): Promise<void> {
  if (process.env.WORKLOOP_DISABLE_RATE_LIMITS === "1") return;
  const { limit, window } = LIMITS[name];
  // Always the service client: hit_rate_limit is not executable by
  // anon/authenticated, so the RPC cannot be called via PostgREST (WL-62).
  const { data, error } = await createServiceClient().rpc("hit_rate_limit", {
    p_key: `${name}:${hashKey(subject)}`,
    p_limit: limit,
    p_window_seconds: window,
  });
  if (error) {
    console.error("[workloop] rate limit check failed", error.message);
    if (FAIL_CLOSED.has(name)) {
      throw new ApiError("rate_limited", "Too many attempts. Please wait a few minutes and try again.");
    }
    return;
  }
  if (data === false) {
    throw new ApiError("rate_limited", "Too many attempts. Please wait a few minutes and try again.");
  }
}

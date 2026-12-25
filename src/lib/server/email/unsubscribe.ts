import "server-only";
import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/server/env";

/**
 * Unsubscribe links work without signing in, so each one carries a signature of the
 * person's id made with a key from WORKLOOP_SECRET. Only Workloop can make one, and a
 * link only ever turns off that one person's emails. Nothing is stored.
 */
function key(): Buffer {
  const secret = env.workloopSecret;
  if (!secret) throw new Error("WORKLOOP_SECRET is not set");
  return Buffer.from(hkdfSync("sha256", secret, "workloop", "workloop:unsubscribe:v1", 32));
}

export function unsubscribeToken(userId: string): string {
  return createHmac("sha256", key()).update(userId).digest("base64url");
}

export function checkUnsubscribeToken(userId: string, token: string): boolean {
  const want = Buffer.from(unsubscribeToken(userId));
  const got = Buffer.from(token);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** The page people open from the email, and the address mail apps call for one-click unsubscribe. */
export function unsubscribeLinks(base: string, userId: string): { page: string; oneClick: string } {
  const q = `u=${encodeURIComponent(userId)}&t=${unsubscribeToken(userId)}`;
  return { page: `${base}/unsubscribe?${q}`, oneClick: `${base}/api/v1/email/unsubscribe?${q}` };
}

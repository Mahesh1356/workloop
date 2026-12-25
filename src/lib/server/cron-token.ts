// No "server-only" import: scripts/migrate.ts (plain Node) uses this too.
import { hkdfSync, timingSafeEqual } from "node:crypto";

/**
 * The key the database scheduler (pg_cron) sends to /api/v1/cron/notifications,
 * made from WORKLOOP_SECRET so there's nothing extra to set up. CRON_SECRET, if
 * set, is accepted as well (Vercel Cron sends that one).
 */
export function cronToken(workloopSecret: string): string {
  return Buffer.from(hkdfSync("sha256", workloopSecret, "workloop", "workloop:cron:v1", 32)).toString("base64url");
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Whether an Authorization header carries CRON_SECRET or the scheduler's key. */
export function cronAuthorized(header: string | null, env: Record<string, string | undefined> = process.env): boolean {
  const got = header ?? "";
  const cron = env.CRON_SECRET?.trim();
  const secret = env.WORKLOOP_SECRET?.trim();
  if (cron && same(got, `Bearer ${cron}`)) return true;
  if (secret && same(got, `Bearer ${cronToken(secret)}`)) return true;
  return false;
}

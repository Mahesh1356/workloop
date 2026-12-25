/**
 * Sends notifications that are due now (chat, webhooks and grouped emails) by calling
 * this site's /api/v1/cron/notifications with the key made from WORKLOOP_SECRET.
 * On a deployed site the database scheduler does this every 2 minutes; use this
 * locally (npm run notify:send) or from your own scheduler.
 */
import { loadEnvConfig } from "@next/env";
import { cronToken } from "../src/lib/server/cron-token";

loadEnvConfig(process.cwd(), true);

async function main() {
  const secret = process.env.WORKLOOP_SECRET?.trim();
  if (!secret) throw new Error("WORKLOOP_SECRET is not set");
  const base = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  const res = await fetch(`${base}/api/v1/cron/notifications`, { headers: { Authorization: `Bearer ${cronToken(secret)}` } });
  const body = await res.text();
  console.log(`${res.status} ${body}`);
  if (!res.ok) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

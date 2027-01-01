import { NextResponse, after, connection, type NextRequest } from "next/server";
import { cronAuthorized } from "@/lib/server/cron-token";
import { flushNotifications } from "@/lib/server/notify/send";
import { dispatchPendingPush } from "@/lib/server/push";
import { flushWeekly } from "@/lib/server/email/deliver";
import { sendUsageStats } from "@/lib/server/usage/report";
import { createServiceClient } from "@/lib/server/supabase";
import { flushAutomations, tick } from "@/lib/server/automations/engine";

/** WL-99: a time limit for the tick, which now also runs automations. */
export const maxDuration = 60;

/**
 * Sends due chat, webhook, email and browser notifications, including retries. Workloop already
 * sends after every change; the database scheduler (pg_cron, set up by scripts/migrate.ts
 * on deploy) calls this every 2 minutes so retries and grouped emails go out while nobody
 * is using the app. On Mondays it also sends the weekly summary (WL-22), and once a day the
 * anonymous usage statistics (WL-55). Needs "Authorization: Bearer <key>": CRON_SECRET, or the key made
 * from WORKLOOP_SECRET (see cron-token.ts).
 */
export async function GET(req: NextRequest) {
  await connection();
  if (!cronAuthorized(req.headers.get("authorization"))) return NextResponse.json({ error: { code: "unauthorized", message: "Not allowed" } }, { status: 401 });
  try {
    let sent = 0;
    for (let i = 0; i < 4; i++) {
      const n = await flushNotifications(50);
      sent += n;
      if (n < 50) break;
    }
    // Automations (WL-32): time triggers, due reminders, then events and due runs.
    await tick().catch((e) => console.error("[cron] automation tick failed:", e));
    await flushAutomations().catch((e) => console.error("[cron] automations failed:", e));
    for (let i = 0; i < 2; i++) {
      const n = await flushNotifications(50);
      sent += n;
      if (n < 50) break;
    }
    // Browser notifications too: notices made by changes that didn't send them (the AI
    // connection, GitHub, database jobs) go out within 2 minutes instead of waiting for
    // the next change in the app.
    await dispatchPendingPush().catch((e) => console.error("[cron] push failed:", e));
    // The Monday summary for managers (WL-22): once per person per week, a few each run.
    sent += await flushWeekly(20);
    // Anonymous usage statistics (WL-55): once a day while on; never fails this run.
    // After the answer, so a slow collector never holds up or times out this run.
    after(() => sendUsageStats({ db: createServiceClient() }).catch((e) => console.error("[cron] usage statistics failed:", e)));
    return NextResponse.json({ ok: true, sent }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[cron] notifications failed:", e);
    return NextResponse.json({ error: { code: "internal", message: "Sending failed" } }, { status: 500 });
  }
}

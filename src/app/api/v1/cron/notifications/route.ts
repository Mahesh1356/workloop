import { NextResponse, connection, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { flushNotifications } from "@/lib/server/notify/send";

/**
 * Sends due chat and webhook notifications, including retries. Workloop already sends
 * after every change; call this every few minutes from any scheduler if you want retries
 * to go out while nobody is using the app. Needs "Authorization: Bearer <CRON_SECRET>".
 */
export async function GET(req: NextRequest) {
  await connection();
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret ?? ""}`;
  const ok = !!secret && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
  if (!ok) return NextResponse.json({ error: { code: "unauthorized", message: "Not allowed" } }, { status: 401 });
  try {
    let sent = 0;
    for (let i = 0; i < 4; i++) {
      const n = await flushNotifications(50);
      sent += n;
      if (n < 50) break;
    }
    return NextResponse.json({ ok: true, sent }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[cron] notifications failed:", e);
    return NextResponse.json({ error: { code: "internal", message: "Sending failed" } }, { status: 500 });
  }
}

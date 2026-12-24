import { NextResponse, connection, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { purgeTrash } from "@/lib/server/trash";
import { flushNotifications } from "@/lib/server/notify/send";
import { createServiceClient } from "@/lib/server/supabase";
import { autoUpdate } from "@/lib/server/github-update";
import { isNewer, latestRelease, releasesRepo } from "@/app/api/v1/updates/_lib/check";

async function runAutoUpdate() {
  const svc = createServiceClient();
  const { data: ws } = await svc
    .from("workspace_settings")
    .select("latest_version,latest_checked_at,latest_notes,latest_url,latest_security")
    .eq("id", 1)
    .single();
  if (!ws) return null;
  const latest = await latestRelease(svc, ws, false);
  return autoUpdate(latest.version, isNewer(latest.version), releasesRepo());
}

/**
 * Daily Vercel Cron job (see vercel.json): deletes what has been in the trash
 * for 30 days. Vercel sends "Authorization: Bearer <CRON_SECRET>"; without
 * CRON_SECRET set, this route refuses every call.
 */
export async function GET(req: NextRequest) {
  await connection();
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret ?? ""}`;
  const ok = !!secret && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
  if (!ok) return NextResponse.json({ error: { code: "unauthorized", message: "Not allowed" } }, { status: 401 });
  try {
    const purged = await purgeTrash();
    // The same daily run sends any notification retries still waiting and trims the delivery log.
    await flushNotifications(50).catch((e) => console.error("[cron] notifications:", e));
    await createServiceClient().rpc("notification_cleanup");
    // Expired AI-app sign-in codes and tokens.
    await createServiceClient().rpc("oauth_purge_expired");
    // Automatic updates (off unless an admin turned them on): start the newest release once.
    const updated = await runAutoUpdate().catch((e) => {
      console.error("[cron] auto-update:", e);
      return null;
    });
    return NextResponse.json({ ok: true, purged, updating: updated }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[cron] purge-trash failed:", e);
    return NextResponse.json({ error: { code: "internal", message: "Purge failed" } }, { status: 500 });
  }
}

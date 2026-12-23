import { NextResponse, connection, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { purgeTrash } from "@/lib/server/trash";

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
    return NextResponse.json({ ok: true, purged }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[cron] purge-trash failed:", e);
    return NextResponse.json({ error: { code: "internal", message: "Purge failed" } }, { status: 500 });
  }
}

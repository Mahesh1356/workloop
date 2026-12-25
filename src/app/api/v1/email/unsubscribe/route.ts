import { NextResponse, connection, type NextRequest } from "next/server";
import { z } from "zod";
import { createServiceClient } from "@/lib/server/supabase";
import { checkUnsubscribeToken } from "@/lib/server/email/unsubscribe";

/**
 * Turns off one person's Workloop emails, without signing in. Called by the
 * unsubscribe page and by mail apps' one-click unsubscribe (RFC 8058: a POST to the
 * List-Unsubscribe address). The link's signature proves it was made for this person.
 * They can turn emails back on in Settings → Notifications.
 */
const query = z.object({ u: z.uuid(), t: z.string().min(20).max(100) });

export async function POST(req: NextRequest) {
  await connection();
  const q = query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!q.success || !checkUnsubscribeToken(q.data.u, q.data.t)) {
    return NextResponse.json({ error: { code: "bad_request", message: "This unsubscribe link isn't valid." } }, { status: 400 });
  }
  const { error } = await createServiceClient().rpc("email_unsubscribe", { p_user: q.data.u });
  if (error) {
    console.error("[email] unsubscribe failed:", error);
    return NextResponse.json({ error: { code: "internal", message: "Couldn't unsubscribe. Try again." } }, { status: 500 });
  }
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}

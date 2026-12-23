import { z } from "zod";
import { route } from "@/lib/api/route";
import { badRequest, fromDbError, notFound } from "@/lib/api/errors";
import { createServiceClient } from "@/lib/server/supabase";
import { loadChannel, scheduleFlush } from "../../../../_lib/channels";

const params = z.object({ id: z.uuid(), deliveryId: z.uuid() });

/** Send a failed or stopped delivery again now. */
export const POST = route({ params }, async ({ db, params: p }) => {
  await loadChannel(db, p.id);
  const { data: row, error } = await db.from("notification_outbox").select("id,status").eq("id", p.deliveryId).eq("channel_id", p.id).maybeSingle();
  if (error) throw fromDbError(error);
  if (!row) throw notFound("Delivery not found");
  if (!["failed", "dead"].includes(row.status)) throw badRequest("Only failed deliveries can be sent again");
  const svc = createServiceClient();
  const { error: e2 } = await svc
    .from("notification_outbox")
    .update({ status: "pending", next_attempt_at: new Date().toISOString(), attempts: 0 })
    .eq("id", p.deliveryId);
  if (e2) throw fromDbError(e2);
  scheduleFlush();
  return { ok: true };
});

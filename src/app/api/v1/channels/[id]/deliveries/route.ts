import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { loadChannel, scheduleFlush } from "../../_lib/channels";

const params = z.object({ id: z.uuid() });

/** The channel's last 50 deliveries, newest first. Opening the log also sends anything that is due. */
export const GET = route({ params }, async ({ db, params: p }) => {
  await loadChannel(db, p.id);
  const deliveries = must(
    await db
      .from("notification_outbox")
      .select("id,event,status,attempts,response_status,last_error,next_attempt_at,created_at,sent_at")
      .eq("channel_id", p.id)
      .order("created_at", { ascending: false })
      .limit(50),
  );
  scheduleFlush();
  return { deliveries };
});

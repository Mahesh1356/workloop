import { route } from "@/lib/api/route";
import { fromDbError, notFound } from "@/lib/api/errors";
import { idParam } from "../../_lib/items";

/**
 * WL-24: automatic time tracking. Working time the ticket spent in progress (In progress,
 * In review…), from its status history: 9:00–17:00, Monday to Friday, in the assignee's time
 * zone, skipping their time off. Nobody enters it by hand.
 */
export const GET = route({ params: idParam }, async ({ db, params }) => {
  const [time, item] = await Promise.all([
    db.rpc("item_work_time", { p_item: params.id }),
    db.from("work_items").select("estimate_hours").eq("id", params.id).is("deleted_at", null).maybeSingle(),
  ]);
  if (time.error) throw fromDbError(time.error);
  if (item.error) throw fromDbError(item.error);
  const t = time.data?.[0];
  if (!t || !item.data) throw notFound("Ticket not found");
  return {
    minutes: t.minutes,
    started_at: t.started_at,
    done_at: t.done_at,
    in_progress: t.in_progress,
    time_zone: t.time_zone,
    estimate_hours: item.data.estimate_hours == null ? null : Number(item.data.estimate_hours),
  };
});

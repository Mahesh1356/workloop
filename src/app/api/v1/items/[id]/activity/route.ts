import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { ACTIVITY_COLS, idParam } from "../../_lib/items";

const query = z.object({
  before: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

/** Older activity for a ticket, newest first (keyset paging on created_at). */
export const GET = route({ params: idParam, query }, async ({ db, params, query }) => {
  let q = db.from("activity_log").select(ACTIVITY_COLS).eq("work_item_id", params.id);
  if (query.before) q = q.lt("created_at", query.before);
  const rows = must(await q.order("created_at", { ascending: false }).limit(query.limit + 1));
  return { activity: rows.slice(0, query.limit), has_more: rows.length > query.limit };
});

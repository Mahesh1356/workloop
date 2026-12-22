import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";

const query = z.object({
  before: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  unread: z.enum(["0", "1"]).default("0"),
});

/** My notifications, newest first, with keyset paging. RLS: own rows only. */
export const GET = route({ query }, async ({ db, query, user }) => {
  let q = db.from("my_notifications").select("*").eq("user_id", user.id);
  if (query.before) q = q.lt("created_at", query.before);
  if (query.unread === "1") q = q.is("read_at", null);
  const [rows, unread] = await Promise.all([
    q.order("created_at", { ascending: false }).limit(query.limit + 1),
    db.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).is("read_at", null),
  ]);
  if (unread.error) throw fromDbError(unread.error);
  const list = must(rows);
  return { notifications: list.slice(0, query.limit), has_more: list.length > query.limit, unread: unread.count ?? 0 };
});

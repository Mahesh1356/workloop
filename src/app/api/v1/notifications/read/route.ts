import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { uuid } from "@/lib/shared/schemas";

const body = z
  .object({ ids: z.array(uuid).max(500).optional(), all: z.boolean().optional(), unread: z.boolean().optional() })
  .refine((b) => b.all || b.ids?.length, "Pass ids or all");

/** Mark notifications read (or unread again with unread: true). */
export const POST = route({ usage: "notification_read", body }, async ({ db, body, user }) => {
  let q = db
    .from("notifications")
    .update({ read_at: body.unread ? null : new Date().toISOString() })
    .eq("user_id", user.id);
  q = body.unread ? q.not("read_at", "is", null) : q.is("read_at", null);
  if (!body.all) q = q.in("id", body.ids!);
  const rows = must(await q.select("id"));
  return { updated: rows.length };
});

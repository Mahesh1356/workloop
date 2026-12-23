import { z } from "zod";
import { route } from "@/lib/api/route";
import { fromDbError, notFound } from "@/lib/api/errors";

const params = z.object({ id: z.uuid(), linkId: z.uuid() });

/** Unlink an Intercom conversation (people who can edit the ticket's project). Nothing changes in Intercom. */
export const DELETE = route({ params }, async ({ db, params: p }) => {
  const { data, error } = await db.from("intercom_links").delete().eq("id", p.linkId).eq("work_item_id", p.id).select("id");
  if (error) throw fromDbError(error);
  if (!data?.length) throw notFound("Link not found");
  return { ok: true };
});

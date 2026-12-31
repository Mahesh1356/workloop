import { route } from "@/lib/api/route";
import { ApiError, fromDbError, notFound } from "@/lib/api/errors";
import { idParam, loadItemRow } from "../../_lib/items";

/** Restore a ticket from Trash (project admins; enforced by a DB trigger). */
export const POST = route({ usage: "ticket_restored", params: idParam }, async ({ db, params }) => {
  const r = await db.from("work_items").update({ deleted_at: null }).eq("id", params.id).not("deleted_at", "is", null).select("id");
  if (r.error) throw fromDbError(r.error);
  if (!r.data.length) {
    const seen = await db.from("work_items").select("id,deleted_at").eq("id", params.id).maybeSingle();
    if (seen.error) throw fromDbError(seen.error);
    if (!seen.data) throw notFound("Ticket not found");
    if (seen.data.deleted_at) throw new ApiError("forbidden", "Only project admins can restore tickets");
  }
  return { item: await loadItemRow(db, params.id, false) };
});

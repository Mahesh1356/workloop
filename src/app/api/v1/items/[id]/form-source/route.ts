import { route } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";
import { idParam } from "../../_lib/items";

/**
 * Where a ticket came from when a form made it: the form's name, who sent it (or
 * "Public visitor"), when, where it was filled and, for form managers, a link to
 * the original response. null when the ticket didn't come from a form.
 */
export const GET = route({ params: idParam }, async ({ db, params }) => {
  const r = await db.rpc("item_form_source", { p_item: params.id });
  if (r.error) throw fromDbError(r.error);
  return { source: r.data ?? null };
});

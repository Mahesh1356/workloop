import { z } from "zod";
import { route } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";
import { RESPONSE_COLS, formParams, loadManagedForm } from "../../_lib/forms";

const query = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
  tickets: z.enum(["all", "with", "without"]).default("all"),
});

/** Responses, newest first, with the ticket each one became (form managers). */
export const GET = route({ params: formParams, query }, async ({ db, params, query: q, user }) => {
  await loadManagedForm(db, params.id, user);
  let qb = db.from("form_responses").select(RESPONSE_COLS, { count: "exact" }).eq("form_id", params.id);
  if (q.tickets === "with") qb = qb.not("work_item_id", "is", null);
  if (q.tickets === "without") qb = qb.is("work_item_id", null);
  const r = await qb.order("number", { ascending: false }).range(q.offset, q.offset + q.limit - 1);
  if (r.error) throw fromDbError(r.error);
  return { responses: r.data ?? [], total: r.count ?? 0 };
});

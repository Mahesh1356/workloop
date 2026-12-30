import { z } from "zod";
import { route } from "@/lib/api/route";
import { updateVersioned } from "@/lib/api/versioned";
import { badRequest, conflict } from "@/lib/api/errors";
import { rankBetween } from "@/lib/shared/rank";
import type { Database } from "@/lib/db/types";
import { idParams, planningError } from "../../../sprints/_lib/planning";

const body = z
  .object({
    version: z.number().int().min(1),
    status_id: z.uuid().optional(),
    rank_before_id: z.uuid().nullable().optional(),
    rank_after_id: z.uuid().nullable().optional(),
    sprint_id: z.uuid().nullable().optional(),
  })
  .refine((b) => !b.rank_before_id || b.rank_before_id !== b.rank_after_id, "Neighbours must differ");

const CARD_FIELDS =
  "id,number,title,status_id,priority,assignee_id,story_points,type_id,due_date,is_blocked,rank,parent_id,version,sprint_id,milestone_id,completed_at";

/**
 * Move a ticket: change status (board column), sprint (null = backlog) and/or rank.
 * rank_before_id = the card that ends up above, rank_after_id = the card below.
 * The new rank comes from those two rows only (plus the nearest global neighbour when one
 * side is open, so keys never collide across lists). Versioned: 409 on a stale version.
 */
export const POST = route({ usage: "ticket_moved_project", params: idParams, body }, async ({ db, params, body: b }) => {
  if (b.rank_before_id === params.id || b.rank_after_id === params.id) throw badRequest("A ticket can't be its own neighbour");
  const patch: Database["public"]["Tables"]["work_items"]["Update"] = {};
  if (b.status_id) patch.status_id = b.status_id;
  if (b.sprint_id !== undefined) patch.sprint_id = b.sprint_id;

  if (b.rank_before_id || b.rank_after_id) {
    const r = await db.rpc("planning_rank_neighbours", {
      p_item: params.id,
      p_before: (b.rank_before_id ?? null) as string,
      p_after: (b.rank_after_id ?? null) as string,
    });
    if (r.error) throw planningError(r.error);
    const n = (r.data ?? {}) as { before: string | null; after: string | null; before_next: string | null; after_prev: string | null };
    if ((b.rank_before_id && !n.before) || (b.rank_after_id && !n.after)) throw conflict("The list changed. Refresh and try again.");
    const lo = b.rank_before_id ? n.before : n.after_prev;
    const hi = b.rank_after_id ? n.after : n.before_next;
    if (lo && hi && lo >= hi) throw conflict("The order changed while you were moving this. Refresh and try again.");
    patch.rank = rankBetween(lo, hi);
  }
  if (!Object.keys(patch).length) throw badRequest("Nothing to change");
  const item = await updateVersioned(db, "work_items", params.id, b.version, patch, CARD_FIELDS);
  return { item };
});

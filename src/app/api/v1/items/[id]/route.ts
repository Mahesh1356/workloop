import { route } from "@/lib/api/route";
import { ApiError, fromDbError, notFound } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import type { Database } from "@/lib/db/types";
import {
  ITEM_TABLE_COLS,
  SIMPLE_FIELDS,
  descriptionPatch,
  idParam,
  loadItemRow,
  notifyNewMentions,
  replaceComponents,
  replaceLabels,
  saveCustomFields,
  updateItemBody,
} from "../_lib/items";
import { statusChangeEvents, type TicketState } from "@/lib/server/usage/tickets";

type ItemUpdate = Database["public"]["Tables"]["work_items"]["Update"];

/**
 * Versioned ticket update. The body carries the version the browser started
 * from; on conflict we answer 409 version_conflict with the current row so the
 * browser can merge or ask "keep mine or keep theirs".
 */
export const PATCH = route({ usage: "ticket_updated", params: idParam, body: updateItemBody }, async ({ db, params, body, user, track }) => {
  const patch: Record<string, unknown> = {};
  // Usage statistics (WL-55): the status before, so a move into Done counts as completed.
  const before = body.status_id !== undefined ? await ticketState(db, params.id) : null;
  for (const f of SIMPLE_FIELDS) if (body[f] !== undefined) patch[f] = body[f];

  let previousDescription: unknown = undefined;
  if (body.description !== undefined) {
    Object.assign(patch, descriptionPatch(body.description));
    const old = await db.from("work_items").select("description").eq("id", params.id).maybeSingle();
    if (old.error) throw fromDbError(old.error);
    previousDescription = old.data?.description ?? null;
  }
  const touchOnly = Object.keys(patch).length === 0;
  if (touchOnly) {
    if (body.label_ids === undefined && body.component_ids === undefined && body.custom_fields === undefined) throw new ApiError("bad_request", "Nothing to change");
    // Labels, components and custom values live in other tables; bump the ticket's version so other screens see a change.
    patch.updated_at = new Date().toISOString();
  }

  await updateVersioned(db, "work_items", params.id, body.version, patch as ItemUpdate, `${ITEM_TABLE_COLS},description,labels:work_item_labels(label_id),components:work_item_components(component_id)`);

  await Promise.all([
    body.label_ids !== undefined ? replaceLabels(db, params.id, body.label_ids) : null,
    body.component_ids !== undefined ? replaceComponents(db, params.id, body.component_ids) : null,
    body.custom_fields !== undefined ? saveCustomFields(db, params.id, body.custom_fields) : null,
    body.description
      ? notifyNewMentions(db, params.id, body.description, previousDescription, user.id).then((n) => n && track("mention_used", undefined, n))
      : null,
  ]);
  const item = await loadItemRow(db, params.id, body.description !== undefined);
  if (before) {
    try {
      for (const e of statusChangeEvents(before, (item as { status_category?: string | null }).status_category ?? null)) track(e.event, e.detail);
    } catch {
      /* statistics only */
    }
  }
  if (body.assignee_id) track("ticket_assigned");
  return { item };
});

/** A ticket's status group, creation time and creator, for usage statistics. Never throws. */
async function ticketState(db: Parameters<typeof loadItemRow>[0], id: string): Promise<TicketState | null> {
  try {
    const [list, row] = await Promise.all([
      db.from("work_item_list").select("status_category,created_at").eq("id", id).maybeSingle(),
      db.from("work_items").select("created_via").eq("id", id).maybeSingle(),
    ]);
    if (!list.data) return null;
    return { category: list.data.status_category ?? null, createdAt: list.data.created_at ?? null, createdVia: row.data?.created_via ?? null };
  } catch {
    return null; // statistics only: never stop the update
  }
}

/** Move a ticket to Trash (members: only tickets they reported; project admins: any). */
export const DELETE = route({ usage: "ticket_deleted", params: idParam }, async ({ db, params }) => {
  const r = await db
    .from("work_items")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", params.id)
    .is("deleted_at", null)
    .select("id,version,deleted_at");
  if (r.error) {
    const e = fromDbError(r.error);
    if (e.code === "forbidden") throw new ApiError("forbidden", "Only project admins can delete tickets reported by others");
    throw e;
  }
  if (!r.data.length) {
    const seen = await db.from("work_items").select("id,version,deleted_at").eq("id", params.id).maybeSingle();
    if (seen.error) throw fromDbError(seen.error);
    if (!seen.data) throw notFound("Ticket not found");
    if (seen.data.deleted_at) return { item: seen.data };
    throw new ApiError("forbidden", "You don't have permission to delete this ticket");
  }
  return { item: r.data[0] };
});

/** Read-only fallback by id (used by links and notifications). */
export const GET = route({ params: idParam }, async ({ db, params }) => {
  const r = await db.from("work_item_list").select("id,key,number,project_key,title").eq("id", params.id).maybeSingle();
  if (r.error) throw fromDbError(r.error);
  if (!r.data) throw notFound("Ticket not found");
  return { item: r.data };
});

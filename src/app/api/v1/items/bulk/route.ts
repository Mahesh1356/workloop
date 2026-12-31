import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, fromDbError } from "@/lib/api/errors";
import { priority, uuid } from "@/lib/shared/schemas";

const body = z
  .object({
    ids: z.array(uuid).min(1).max(500),
    set: z
      .object({
        status_id: uuid.optional(),
        assignee_id: uuid.nullable().optional(),
        priority: priority.optional(),
        sprint_id: uuid.nullable().optional(),
        milestone_id: uuid.nullable().optional(),
        type_id: uuid.optional(),
        story_points: z.number().int().min(0).max(1000).nullable().optional(),
        due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      })
      .strict()
      .optional(),
    labels_add: z.array(uuid).max(50).optional(),
    labels_remove: z.array(uuid).max(50).optional(),
    trash: z.boolean().optional(),
  })
  .strict();

/**
 * Bulk edit: one UPDATE ... WHERE id IN (...) per kind of change. RLS and
 * triggers check every row; if any row is refused the statement fails as a whole.
 */
export const POST = route({ usage: "tickets_bulk_edited", body }, async ({ db, body }) => {
  const ids = [...new Set(body.ids)];
  const now = new Date().toISOString();
  let updated = 0;

  if (body.trash) {
    const r = await db.from("work_items").update({ deleted_at: now }).in("id", ids).is("deleted_at", null).select("id");
    if (r.error) {
      const e = fromDbError(r.error);
      if (e.code === "forbidden") throw new ApiError("forbidden", "Some of these tickets were reported by others; only project admins can delete them");
      throw e;
    }
    return { updated: r.data.length };
  }

  if (body.labels_add?.length) {
    const rows = ids.flatMap((work_item_id) => body.labels_add!.map((label_id) => ({ work_item_id, label_id })));
    const r = await db.from("work_item_labels").upsert(rows, { onConflict: "work_item_id,label_id", ignoreDuplicates: true });
    if (r.error) throw fromDbError(r.error);
  }
  if (body.labels_remove?.length) {
    const r = await db.from("work_item_labels").delete().in("work_item_id", ids).in("label_id", body.labels_remove);
    if (r.error) throw fromDbError(r.error);
  }

  const set = { ...(body.set ?? {}) } as Record<string, unknown>;
  const labelsChanged = !!(body.labels_add?.length || body.labels_remove?.length);
  if (Object.keys(set).length || labelsChanged) {
    if (!Object.keys(set).length) set.updated_at = now; // bump versions so open screens notice label changes
    const r = await db.from("work_items").update(set as never).in("id", ids).is("deleted_at", null).select("id");
    if (r.error) throw fromDbError(r.error);
    updated = r.data.length;
    if (updated === 0) throw new ApiError("forbidden", "You can't edit these tickets");
  }
  return { updated };
});

import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, fromDbError, notFound } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import { uuid } from "@/lib/shared/schemas";
import { WORKLOG_COLS, worklogFields } from "../../items/_lib/worklogs";

const params = z.object({ id: uuid });

/** WL-24: change a time log (versioned): its author, or a project admin. */
export const PATCH = route(
  {
    params,
    body: z.object({ version: z.number().int().min(1), minutes: worklogFields.minutes.optional(), spent_on: worklogFields.spent_on.optional(), note: worklogFields.note.optional() }),
  },
  async ({ db, params, body }) => {
    const { version, ...patch } = body;
    if (patch.note === "") patch.note = null;
    const worklog = await updateVersioned(db, "work_logs", params.id, version, patch, WORKLOG_COLS);
    return { worklog };
  },
);

/** Remove a time log: its author, or a project admin. */
export const DELETE = route({ params }, async ({ db, params }) => {
  const r = await db.from("work_logs").delete().eq("id", params.id).select("id");
  if (r.error) throw fromDbError(r.error);
  if (!r.data.length) {
    const seen = await db.from("work_logs").select("id").eq("id", params.id).maybeSingle();
    if (seen.error) throw fromDbError(seen.error);
    throw seen.data ? new ApiError("forbidden", "You can only remove your own time logs") : notFound("Time log not found");
  }
  return { ok: true };
});

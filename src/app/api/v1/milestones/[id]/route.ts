import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { updateVersioned } from "@/lib/api/versioned";
import { forbidden } from "@/lib/api/errors";
import type { Database } from "@/lib/db/types";
import { idParams, plainDate, rpcData, one } from "../../sprints/_lib/planning";

/** Milestone with progress, its epics (rolled up) and tickets grouped by status category. */
export const GET = route({ params: idParams }, async ({ db, params }) =>
  rpcData(await db.rpc("planning_milestone", { p_id: params.id }), "Milestone not found"),
);

const body = z.object({
  version: z.number().int().min(1),
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(5000).nullable().optional(),
  target_date: plainDate.nullable().optional(),
  state: z.enum(["open", "done", "cancelled"]).optional(),
});

export const PATCH = route({ params: idParams, body }, async ({ db, params, body: b }) => {
  const { version, ...rest } = b;
  const patch: Database["public"]["Tables"]["milestones"]["Update"] = { ...rest };
  if (rest.description !== undefined) patch.description = rest.description || null;
  const milestone = await updateVersioned(db, "milestones", params.id, version, patch);
  return { milestone };
});

/** Soft delete (trash). Tickets keep their link until the milestone is purged. */
export const DELETE = route({ params: idParams }, async ({ db, params }) => {
  const m = one(await db.from("milestones").select("id,project_id").eq("id", params.id).is("deleted_at", null).single(), "Milestone not found");
  const role = (await db.rpc("my_project_role", { p_project: m.project_id })).data;
  if (role !== "admin" && role !== "member") throw forbidden("You don't have permission to delete milestones in this project");
  must(await db.from("milestones").update({ deleted_at: new Date().toISOString() }).eq("id", m.id).select("id").maybeSingle());
  return { ok: true };
});

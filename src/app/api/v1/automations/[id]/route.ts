import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, fromDbError } from "@/lib/api/errors";
import { graphSchema } from "@/lib/shared/automations/graph";
import { loadFlow, needManage, projectPerms, updateFlow } from "@/lib/server/automations/store";
import { idParam, RUN_COLS } from "../_lib";

/** One flow with its last runs. Anyone in the project can look. */
export const GET = route({ params: idParam }, async ({ db, params }) => {
  const flow = await loadFlow(db, params.id);
  const [runs, perms, project] = await Promise.all([
    db.from("automation_runs").select(RUN_COLS).eq("rule_id", flow.id).order("created_at", { ascending: false }).limit(20),
    projectPerms(db, flow.project_id),
    db.from("projects").select("id,key,name,lead_id,automations_paused").eq("id", flow.project_id).single(),
  ]);
  if (runs.error) throw fromDbError(runs.error);
  return { flow, runs: runs.data ?? [], project: project.data, can_manage: perms.includes("automations.manage") };
});

const patchBody = z
  .object({
    version: z.number().int().min(1),
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(2000).optional(),
    graph: graphSchema.optional(),
    enabled: z.boolean().optional(),
    /** From the AI connection: sent after the person said yes, to turn a flow on. */
    confirm: z.boolean().optional(),
  })
  .refine((b) => b.name !== undefined || b.description !== undefined || b.graph !== undefined || b.enabled !== undefined, "Nothing to change");

/**
 * Change a flow. Changes from the AI connection to a flow that's on are kept as a draft
 * ("Use this version" on the canvas), and the AI can turn flows on only where the
 * workspace allows it.
 */
export const PATCH = route({ params: idParam, body: patchBody }, async ({ db, params, body, user, source }) => {
  const out = await updateFlow(db, params.id, user.id, body, source === "ai");
  return { flow: out.flow, draft: out.draft, webhook_token: out.webhookToken };
});

/** Delete a flow and its run log. */
export const DELETE = route({ params: idParam }, async ({ db, params }) => {
  const flow = await loadFlow(db, params.id);
  await needManage(db, flow.project_id);
  const r = await db.from("automation_rules").delete().eq("id", flow.id).select("id");
  if (r.error) throw fromDbError(r.error);
  if (!r.data?.length) throw new ApiError("forbidden", "You can't delete this flow");
  return { ok: true };
});

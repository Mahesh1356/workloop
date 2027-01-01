import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, badRequest, fromDbError } from "@/lib/api/errors";
import { triggerOf, type FlowGraph } from "@/lib/shared/automations/graph";
import { loadFlow, needManage, RULE_SELECT, validateGraph } from "@/lib/server/automations/store";
import { createServiceClient } from "@/lib/server/supabase";
import { idParam } from "../../_lib";

/** A change AI saved to a flow that's on: use it (it goes live at once) or discard it. */
export const POST = route(
  { params: idParam, body: z.object({ action: z.enum(["use", "discard"]), version: z.number().int().min(1) }) },
  async ({ db, params, body, user, source }) => {
    if (source === "ai" && body.action === "use") throw new ApiError("forbidden", "A person uses a draft from the flow's page in Workloop.");
    const flow = await loadFlow(db, params.id);
    const perms = await needManage(db, flow.project_id);
    if (!flow.draft_graph) throw badRequest("This flow has no draft");
    const patch: Record<string, unknown> = { draft_graph: null, draft_by: null, draft_at: null, updated_by: user.id };
    if (body.action === "use") {
      const g = await validateGraph(createServiceClient(), flow.project_id, flow.draft_graph as unknown as FlowGraph, perms);
      patch.graph = g;
      patch.trigger_kind = triggerOf(g)!.kind;
    }
    const r = await db.from("automation_rules").update(patch as never).eq("id", flow.id).eq("version", body.version).select(RULE_SELECT).maybeSingle();
    if (r.error) throw fromDbError(r.error);
    if (!r.data) throw new ApiError("version_conflict", "Someone else saved a newer version of this flow", { current: await loadFlow(db, flow.id) });
    return { flow: r.data };
  },
);

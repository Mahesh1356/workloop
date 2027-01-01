import { z } from "zod";
import { route } from "@/lib/api/route";
import { badRequest } from "@/lib/api/errors";
import { graphSchema, TICKETLESS_TRIGGERS, triggerOf, type FlowGraph } from "@/lib/shared/automations/graph";
import { loadFlow, needManage, validateGraph } from "@/lib/server/automations/store";
import { runNow, startRun, type Rule } from "@/lib/server/automations/engine";
import { createServiceClient } from "@/lib/server/supabase";
import { findTicket, idParam } from "../../_lib";

/**
 * Test a flow on a real ticket without changing anything: each step says what it would
 * do. Send graph to test unsaved changes from the canvas. Approvals follow the Approved
 * path and waits are skipped.
 */
export const POST = route(
  { params: idParam, body: z.object({ item: z.string().trim().max(80).optional(), graph: graphSchema.optional() }) },
  async ({ db, params, body, user }) => {
    const flow = await loadFlow(db, params.id);
    const perms = await needManage(db, flow.project_id);
    const svc = createServiceClient();
    const g = body.graph ? await validateGraph(svc, flow.project_id, body.graph, perms) : (flow.graph as unknown as FlowGraph);
    const t = triggerOf(g);
    if (!t) throw badRequest("Add a trigger first");
    let item: { id: string; key: string } | null = null;
    if (!TICKETLESS_TRIGGERS.includes(t.kind) || body.item) {
      if (body.item) item = await findTicket(db, flow.project_id, body.item);
      else {
        const r = await db.from("work_item_list").select("id,key").eq("project_id", flow.project_id).is("deleted_at", null).order("updated_at", { ascending: false }).limit(1).maybeSingle();
        if (!r.data) throw badRequest("This project has no tickets to test on yet");
        item = { id: r.data.id, key: r.data.key ?? "" };
      }
    }
    const rule = { ...(flow as unknown as Rule), graph: g, enabled: true };
    const started = await startRun(svc, rule, {
      itemId: item?.id ?? null,
      ctx: { flow: { name: flow.name }, trigger: { kind: t.kind, userId: user.id, userName: user.displayName, actorKind: "person", changes: {} } },
      source: "dry_run",
      startedBy: user.id,
    });
    const result = await runNow(svc, started!.id, true);
    return { run_id: started!.id, ticket: item, status: result.status, steps: result.steps, error: result.error ?? null };
  },
);

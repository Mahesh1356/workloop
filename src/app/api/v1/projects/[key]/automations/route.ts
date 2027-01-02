import { NextResponse } from "next/server";

import { route } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";
import { flowInputSchema, MAX_FLOWS_PER_PROJECT } from "@/lib/shared/automations/graph";
import { createFlow, projectPerms, RULE_SELECT } from "@/lib/server/automations/store";
import { keyParams, resolveProject } from "../../_lib/project";

/**
 * Automations (WL-32): the project's flows. Everyone in the project can see them and
 * their runs; project admins and people with "Manage automations" can change them.
 */
export const GET = route({ params: keyParams }, async ({ db, params }) => {
  // The workspace switches don't depend on the project, so they load alongside it (one less wait on a far-away database).
  const [p, ws] = await Promise.all([
    resolveProject(db, params.key),
    db.from("workspace_settings").select("automations_enabled,automations_ai_can_enable").eq("id", 1).maybeSingle(),
  ]);
  const [flows, perms, proj, counts] = await Promise.all([
    db.from("automation_rules").select(RULE_SELECT).eq("project_id", p.id).order("created_at"),
    projectPerms(db, p.id),
    db.from("projects").select("automations_paused,lead_id").eq("id", p.id).single(),
    db.rpc("automation_run_counts", { p_project: p.id }),
  ]);
  if (flows.error) throw fromDbError(flows.error);
  return {
    flows: flows.data ?? [],
    run_counts: counts.data ?? [],
    can_manage: perms.includes("automations.manage"),
    paused: !!proj.data?.automations_paused,
    workspace_enabled: ws.data?.automations_enabled !== false,
    ai_can_enable: !!ws.data?.automations_ai_can_enable,
    max_flows: MAX_FLOWS_PER_PROJECT,
  };
});


/** Create a flow (always switched off until someone turns it on). */
export const POST = route({ params: keyParams, body: flowInputSchema }, async ({ db, params, body, user, source }) => {
  const p = await resolveProject(db, params.key);
  const out = await createFlow(db, p.id, user.id, { ...body, viaAi: source === "ai" });
  return NextResponse.json({ flow: out.flow, webhook_token: out.webhookToken }, { status: 201 });
});



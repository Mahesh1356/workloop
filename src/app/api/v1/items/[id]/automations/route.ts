import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, badRequest, fromDbError, notFound } from "@/lib/api/errors";
import { runNow, startRun, type Rule } from "@/lib/server/automations/engine";
import { graphSchema } from "@/lib/shared/automations/graph";
import { createServiceClient } from "@/lib/server/supabase";
import { kickAutomations } from "@/app/api/v1/automations/_lib";

const params = z.object({ id: z.uuid() });

/**
 * For a ticket's page: flows that can be run by hand (More actions › Run automation),
 * approvals waiting on this ticket, and the latest runs on it.
 */
export const GET = route({ params }, async ({ db, params }) => {
  const item = await db.from("work_items").select("id,project_id").eq("id", params.id).maybeSingle();
  if (item.error) throw fromDbError(item.error);
  if (!item.data) throw notFound("Ticket not found");
  const [manual, approvals, runs] = await Promise.all([
    db.from("automation_rules").select("id,name,description").eq("project_id", item.data.project_id).eq("enabled", true).eq("trigger_kind", "manual").order("name"),
    db.from("automation_approvals").select("id,question,assignee_id,status,expires_at,created_at,rule:automation_rules(id,name),assignee:profiles!automation_approvals_assignee_id_fkey(user_id,display_name,avatar_path)").eq("item_id", params.id).eq("status", "pending").order("created_at"),
    db.from("automation_runs").select("id,rule_id,status,source,error,created_at,finished_at,rule:automation_rules(name)").eq("item_id", params.id).neq("source", "dry_run").order("created_at", { ascending: false }).limit(10),
  ]);
  if (manual.error) throw fromDbError(manual.error);
  if (approvals.error) throw fromDbError(approvals.error);
  return { manual: manual.data ?? [], approvals: approvals.data ?? [], runs: runs.data ?? [] };
});

/** Run a flow with the "Run by hand" trigger on this ticket, now. Anyone who can edit the ticket may. */
export const POST = route({ params, body: z.object({ flow_id: z.uuid() }) }, async ({ db, params, body, user }) => {
  const item = await db.from("work_items").select("id,project_id").eq("id", params.id).is("deleted_at", null).maybeSingle();
  if (item.error) throw fromDbError(item.error);
  if (!item.data) throw notFound("Ticket not found");
  const canEdit = await db.rpc("my_project_permissions", { p_project: item.data.project_id });
  const perms = (canEdit.data ?? []) as string[];
  if (!perms.some((p) => p === "tickets.edit" || p === "tickets.transition" || p === "automations.manage")) {
    throw new ApiError("forbidden", "Your project role doesn't allow running flows");
  }
  const svc = createServiceClient();
  const f = await svc.from("automation_rules").select("id,project_id,name,enabled,trigger_kind,graph,version,created_by,health,busy_notified_at,loop_notified_at").eq("id", body.flow_id).maybeSingle();
  if (!f.data || f.data.project_id !== item.data.project_id) throw notFound("Flow not found in this project");
  if (f.data.trigger_kind !== "manual") throw badRequest("This flow doesn't run by hand");
  if (!f.data.enabled) throw badRequest("This flow is turned off");
  const g = graphSchema.safeParse(f.data.graph);
  if (!g.success) throw badRequest("This flow can't run right now");
  const rule = { ...(f.data as unknown as Rule), graph: g.data };
  const started = await startRun(svc, rule, {
    itemId: item.data.id,
    ctx: { flow: { name: rule.name }, trigger: { kind: "manual", userId: user.id, userName: user.displayName, actorKind: "person" } },
    source: "manual",
    startedBy: user.id,
  });
  const result = started?.status === "queued" ? await runNow(svc, started.id) : { status: started?.status ?? "blocked", steps: [] };
  kickAutomations();
  return { run_id: started?.id ?? null, status: result.status, steps: result.steps, error: "error" in result ? (result.error ?? null) : null };
});

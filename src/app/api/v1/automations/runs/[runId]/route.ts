import { z } from "zod";
import { route } from "@/lib/api/route";
import { badRequest, fromDbError, notFound } from "@/lib/api/errors";
import { needManage } from "@/lib/server/automations/store";
import { createServiceClient } from "@/lib/server/supabase";
import { RUN_COLS, kickAutomations } from "../../_lib";

const params = z.object({ runId: z.uuid() });

/** One run: what each step did, with the flow as it was when the run started. */
export const GET = route({ params }, async ({ db, params }) => {
  const r = await db.from("automation_runs").select(`${RUN_COLS},graph,item:work_items(number,title)`).eq("id", params.runId).maybeSingle();
  if (r.error) throw fromDbError(r.error);
  if (!r.data) throw notFound("Run not found");
  const [steps, approvals] = await Promise.all([
    db.from("automation_run_steps").select("id,node_id,node_type,status,summary,error,ms,created_at").eq("run_id", params.runId).order("created_at"),
    db.from("automation_approvals").select("id,node_id,question,assignee_id,status,note,answered_by,answered_at,expires_at,created_at").eq("run_id", params.runId),
  ]);
  return { run: r.data, steps: steps.data ?? [], approvals: approvals.data ?? [] };
});

/** Retry a failed run from the step that failed, or cancel a waiting or queued run. */
export const POST = route({ params, body: z.object({ action: z.enum(["retry", "cancel"]) }) }, async ({ db, params, body }) => {
  const r = await db.from("automation_runs").select("id,project_id,status").eq("id", params.runId).maybeSingle();
  if (r.error) throw fromDbError(r.error);
  if (!r.data) throw notFound("Run not found");
  await needManage(db, r.data.project_id);
  const svc = createServiceClient();
  if (body.action === "cancel") {
    if (!["queued", "waiting", "running"].includes(r.data.status)) throw badRequest("Only queued or waiting runs can be cancelled");
    await svc.from("automation_approvals").update({ status: "cancelled" }).eq("run_id", params.runId).eq("status", "pending");
    await svc.from("automation_runs").update({ status: "cancelled", finished_at: new Date().toISOString(), error: "Cancelled by a person" }).eq("id", params.runId);
    return { status: "cancelled" };
  }
  if (r.data.status !== "failed") throw badRequest("Only failed runs can be retried");
  await svc.from("automation_runs").update({ status: "queued", attempts: 0, next_attempt_at: new Date().toISOString(), finished_at: null, error: null }).eq("id", params.runId);
  kickAutomations();
  return { status: "queued" };
});

import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, badRequest, fromDbError, notFound } from "@/lib/api/errors";
import { projectPerms } from "@/lib/server/automations/store";
import { runNow } from "@/lib/server/automations/engine";
import { createServiceClient } from "@/lib/server/supabase";
import { kickAutomations } from "../../_lib";

/**
 * Answer an approval step: the person asked, or anyone who manages the project's
 * automations. The run carries on at once down the Approved or Rejected path.
 */
export const POST = route(
  { params: z.object({ id: z.uuid() }), body: z.object({ decision: z.enum(["approved", "rejected"]), note: z.string().trim().max(1000).optional() }) },
  async ({ db, params, body, user }) => {
    const a = await db.from("automation_approvals").select("id,run_id,project_id,assignee_id,status,expires_at").eq("id", params.id).maybeSingle();
    if (a.error) throw fromDbError(a.error);
    if (!a.data) throw notFound("Approval not found");
    if (a.data.status !== "pending") throw badRequest("This was already answered");
    if (a.data.assignee_id !== user.id && !(await projectPerms(db, a.data.project_id)).includes("automations.manage")) {
      throw new ApiError("forbidden", "Only the person asked, or someone who manages this project's automations, can answer");
    }
    const svc = createServiceClient();
    const u = await svc
      .from("automation_approvals")
      .update({ status: body.decision, note: body.note ?? null, answered_by: user.id, answered_at: new Date().toISOString() })
      .eq("id", params.id)
      .eq("status", "pending")
      .select("id");
    if (!u.data?.length) throw badRequest("This was already answered");
    await svc.from("automation_runs").update({ next_attempt_at: new Date().toISOString() }).eq("id", a.data.run_id).eq("status", "waiting");
    const result = await runNow(svc, a.data.run_id).catch((e) => {
      console.error("[automations] resume failed:", e);
      return null;
    });
    kickAutomations();
    return { status: body.decision, run_status: result?.status ?? "queued" };
  },
);

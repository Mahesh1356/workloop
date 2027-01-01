import { route } from "@/lib/api/route";
import { badRequest, fromDbError } from "@/lib/api/errors";
import { loadFlow, needManage, newHookToken } from "@/lib/server/automations/store";
import { appUrl } from "@/lib/server/app-url";
import { idParam } from "../../_lib";

/** Make a new address for an "Incoming webhook" flow (the old one stops working). Shown once. */
export const POST = route({ params: idParam }, async ({ db, params, source }) => {
  if (source === "ai") throw badRequest("Make a new webhook address from the flow's page in Workloop.");
  const flow = await loadFlow(db, params.id);
  await needManage(db, flow.project_id);
  if (flow.trigger_kind !== "webhook") throw badRequest("This flow doesn't start from a webhook");
  const hook = newHookToken();
  const r = await db.from("automation_rules").update({ webhook_token_hash: hook.hash, webhook_token_prefix: hook.prefix }).eq("id", flow.id).select("id").single();
  if (r.error) throw fromDbError(r.error);
  const base = (await appUrl()) ?? "";
  return { token: hook.token, url: `${base.replace(/\/$/, "")}/api/v1/automations/hooks/${hook.token}` };
});

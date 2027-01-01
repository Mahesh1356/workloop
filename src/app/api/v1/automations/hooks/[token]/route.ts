import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, badRequest } from "@/lib/api/errors";
import { hashToken } from "@/lib/server/automations/store";
import { startRun, type Rule } from "@/lib/server/automations/engine";
import { graphSchema } from "@/lib/shared/automations/graph";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { kickAutomations } from "../../_lib";

/**
 * Incoming webhook (WL-119): another app POSTs JSON to a flow's own address. The body is
 * available to the flow as {{webhook.body}} (or {{webhook.body.some.field}}). Send
 * "ticket": "KEY-12" to run it on a ticket of the flow's project. No sign-in: the address
 * is the secret, so keep it private (make a new one from the flow's page if it leaks).
 */
export const POST = route(
  { auth: "public", params: z.object({ token: z.string().regex(/^wl_hook_[A-Za-z0-9_-]{20,64}$/) }), maxBody: 64_000, limit: "webhook" },
  async ({ req, params, service }) => {
    const svc = service();
    const found = await svc
      .from("automation_rules")
      .select("id,project_id,name,enabled,trigger_kind,graph,version,created_by,health,busy_notified_at,loop_notified_at")
      .eq("webhook_token_hash", hashToken(params.token))
      .maybeSingle();
    if (!found.data || found.data.trigger_kind !== "webhook") throw new ApiError("not_found", "No flow has this address");
    await checkRateLimit(svc, "webhook", `hook:${found.data.id}`);
    if (!found.data.enabled) throw new ApiError("conflict", "This flow is turned off");
    let body: unknown = null;
    const text = await req.text();
    if (text.length > 64_000) throw new ApiError("payload_too_large", "The body is over 64 KB");
    if (text.trim()) {
      try {
        body = JSON.parse(text);
      } catch {
        throw badRequest("Send JSON");
      }
    }
    const g = graphSchema.safeParse(found.data.graph);
    if (!g.success) throw new ApiError("conflict", "This flow can't run right now");
    let itemId: string | null = null;
    const ticket = body && typeof body === "object" ? (body as { ticket?: unknown }).ticket : undefined;
    if (typeof ticket === "string" && /^[A-Za-z][A-Za-z0-9]{1,5}-\d{1,9}$/.test(ticket)) {
      const t = await svc.from("work_item_list").select("id,project_id").eq("key", ticket.toUpperCase()).is("deleted_at", null).maybeSingle();
      if (t.data?.project_id === found.data.project_id) itemId = t.data.id;
    }
    const rule = { ...(found.data as unknown as Rule), graph: g.data };
    const run = await startRun(svc, rule, { itemId, ctx: { flow: { name: rule.name }, trigger: { kind: "webhook", actorKind: "system" }, webhook: { body } }, source: "webhook" });
    kickAutomations();
    return NextResponse.json({ ok: true, run_id: run?.id ?? null }, { status: 202 });
  },
);

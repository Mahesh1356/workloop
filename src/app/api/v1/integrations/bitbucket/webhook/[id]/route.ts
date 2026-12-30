import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, fromDbError, notFound, unauthorized } from "@/lib/api/errors";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { verifySignature } from "../../../_lib/github-parse";
import { parseBitbucket } from "../../../_lib/bitbucket-parse";

/** Vercel functions accept request bodies up to 4.5 MB, so larger deliveries are refused with 413. */
const MAX_BODY = 4_500_000;

/**
 * Bitbucket Cloud webhook receiver (one URL per connection). Same safety as the
 * GitHub receiver: the service client only reads this connection's secret to
 * check the X-Hub-Signature HMAC, and only after it matches does
 * github_ingest link tickets of the connection's own project.
 */
export const POST = route(
  { usage: "bitbucket_event_received", usageSource: "automation", auth: "public", params: z.object({ id: z.uuid() }) },
  async ({ req, db, params, ip, service }) => {
    await checkRateLimit(db, "webhook", `ip:${ip}`);
    const len = Number(req.headers.get("content-length") ?? "0");
    if (len > MAX_BODY) throw new ApiError("payload_too_large", "Payload is too large");
    const raw = await req.text();
    if (raw.length > MAX_BODY) throw new ApiError("payload_too_large", "Payload is too large");

    const svc = service();
    const { data: rows, error } = await svc.rpc("github_webhook_secret", { p_connection: params.id });
    if (error) throw fromDbError(error);
    const conn = rows?.[0];
    if (!conn || conn.provider !== "bitbucket") throw notFound("Unknown webhook");

    if (!verifySignature(conn.secret, raw, req.headers.get("x-hub-signature-256") ?? req.headers.get("x-hub-signature"))) {
      throw unauthorized("Signature does not match. Check the secret in your Bitbucket webhook settings.");
    }
    await checkRateLimit(db, "webhook", `conn:${params.id}`);

    const eventKey = (req.headers.get("x-event-key") ?? "unknown").slice(0, 60);
    const delivery = (req.headers.get("x-request-uuid") ?? req.headers.get("x-hook-uuid"))?.slice(0, 100) ?? null;

    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      await svc.rpc("github_ingest", {
        p_connection: params.id, p_delivery: delivery ?? "", p_event: eventKey, p_action: "", p_repo: "", p_refs: [],
        p_message: "error: Body is not JSON.",
      });
      throw new ApiError("bad_request", "Body must be JSON");
    }

    const parsed = parseBitbucket(eventKey, payload);
    const { data, error: ingestError } = await svc.rpc("github_ingest", {
      p_connection: params.id,
      p_delivery: delivery ?? "",
      p_event: parsed.event,
      p_action: parsed.action ?? "",
      p_repo: parsed.repo ?? "",
      p_refs: parsed.refs,
      p_message: parsed.message,
    });
    if (ingestError) throw fromDbError(ingestError);
    return NextResponse.json({ ok: true, ...(data as object) });
  },
);

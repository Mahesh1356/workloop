import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, fromDbError, notFound, unauthorized } from "@/lib/api/errors";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { parseDelivery, verifySignature } from "../../../_lib/github-parse";

/** Vercel functions accept request bodies up to 4.5 MB, so larger deliveries are refused with 413. */
const MAX_BODY = 4_500_000;

/**
 * GitHub webhook receiver (one payload URL per connection; each team adds it to its own repo).
 *
 * Why the service client is used here: GitHub calls without a Workloop session, so RLS would
 * hide everything. It is used for exactly two calls, both service-only definer functions:
 *  1. `github_webhook_secret(id)`: a keyed read of this connection's secret, needed to verify
 *     the X-Hub-Signature-256 HMAC. The secret never leaves the server.
 *  2. `github_ingest(...)`: only AFTER the signature matched. The function itself accepts only a
 *     valid connection id and links only tickets whose key (or old key) belongs to that
 *     connection's project; it writes refs, moves merged tickets and logs "GitHub" activity.
 * Nothing read with the service client is returned to the caller.
 */
export const POST = route(
  { usage: "github_event_received", usageSource: "automation", auth: "public", params: z.object({ id: z.uuid() }) },
  async ({ req, db, params, ip, service }) => {
    // Cheap per-IP limit before any work (anonymous client, so no service use yet).
    await checkRateLimit(db, "webhook", `ip:${ip}`);

    const len = Number(req.headers.get("content-length") ?? "0");
    if (len > MAX_BODY) throw new ApiError("payload_too_large", "Payload is too large");
    const raw = await req.text();
    if (raw.length > MAX_BODY) throw new ApiError("payload_too_large", "Payload is too large");

    const svc = service();
    const { data: rows, error } = await svc.rpc("github_webhook_secret", { p_connection: params.id });
    if (error) throw fromDbError(error);
    const conn = rows?.[0];
    if (!conn || conn.provider !== "github") throw notFound("Unknown webhook");

    if (!verifySignature(conn.secret, raw, req.headers.get("x-hub-signature-256"))) {
      throw unauthorized("Signature does not match. Check the secret in your GitHub webhook settings.");
    }
    await checkRateLimit(db, "webhook", `conn:${params.id}`);

    const event = (req.headers.get("x-github-event") ?? "unknown").slice(0, 60);
    const delivery = req.headers.get("x-github-delivery")?.slice(0, 100) ?? null;

    let payload: unknown;
    try {
      const ct = req.headers.get("content-type") ?? "";
      payload = JSON.parse(ct.includes("application/x-www-form-urlencoded") ? (new URLSearchParams(raw).get("payload") ?? "") : raw);
    } catch {
      await svc.rpc("github_ingest", {
        p_connection: params.id, p_delivery: delivery ?? "", p_event: event, p_action: "", p_repo: "", p_refs: [],
        p_message: "error: Body is not JSON. Set the content type to application/json.",
      });
      throw new ApiError("bad_request", "Body must be JSON");
    }

    const parsed = parseDelivery(event, payload);
    const { data, error: ingestError } = await svc.rpc("github_ingest", {
      p_connection: params.id,
      p_delivery: delivery ?? "",
      p_event: event,
      p_action: parsed.action ?? "",
      p_repo: parsed.repo ?? "",
      p_refs: parsed.refs,
      p_message: parsed.message,
    });
    if (ingestError) throw fromDbError(ingestError);
    return NextResponse.json({ ok: true, ...(data as object) });
  },
);

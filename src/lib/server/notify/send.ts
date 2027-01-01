import "server-only";
import { appUrl } from "@/lib/server/app-url";
import { createHmac, randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { testHooksOn } from "@/lib/server/env";
import { createServiceClient } from "@/lib/server/supabase";
import { unseal } from "@/lib/server/seal";
import { build, checkUrl, describe, webhookBody, type ChannelKind, type EventPayload } from "./format";
import { pinnedRequest } from "@/lib/server/pinned-fetch";
import { track } from "@/lib/server/usage/track";

const TIMEOUT_MS = 10_000;

/** True for loopback, private, link-local, CGNAT and other non-public addresses. */
export function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (v === 6) {
    const s = ip.toLowerCase();
    if (s === "::" || s === "::1") return true;
    const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(s);
  }
  return true;
}

/** Private targets are allowed only outside production (local testing). Also used for email servers. */
export const allowPrivate = () => testHooksOn() && process.env.WORKLOOP_BLOCK_PRIVATE_WEBHOOKS !== "1";

/**
 * The validated public addresses for this URL, or null when private targets
 * are allowed (local testing). Callers must connect to these exact addresses
 * (pinnedRequest), never re-resolve the name: re-resolving is the DNS
 * rebinding hole (WL-64).
 */
async function assertPublic(url: URL): Promise<string[] | null> {
  if (allowPrivate()) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (!addrs.length || addrs.some(isPrivateAddress)) throw new SendError("The address points to a private network.", null, true);
  return addrs;
}

export class SendError extends Error {
  constructor(message: string, public status: number | null, public permanent = false) {
    super(message);
  }
}

export type Target = { kind: ChannelKind; url: string; signingSecret?: string | null };

/** Sends one event to one channel. Throws SendError with a short readable reason. */
export async function deliver(target: Target, deliveryId: string, p: EventPayload, base?: string): Promise<number> {
  const appUrl = base ?? (await siteBase());
  const checked = checkUrl(target.kind, target.url);
  if (!checked.ok) throw new SendError(checked.message, null, true);
  const url = checked.url;
  const addresses = await assertPublic(url);

  let body: string;
  let contentType = "application/json";
  const headers: Record<string, string> = { "User-Agent": "Workloop-Notifications/1" };
  if (target.kind === "webhook") {
    body = webhookBody(deliveryId, p, appUrl);
    const ts = Math.floor(Date.now() / 1000).toString();
    headers["X-Workloop-Event"] = p.event;
    headers["X-Workloop-Delivery"] = deliveryId;
    headers["X-Workloop-Timestamp"] = ts;
    if (target.signingSecret) headers["X-Workloop-Signature"] = `sha256=${signWebhook(target.signingSecret, ts, body)}`;
  } else {
    const b = build(target.kind, describe(p, appUrl));
    body = b.body;
    contentType = b.contentType;
    for (const [k, v] of Object.entries(b.query ?? {})) url.searchParams.set(k, v);
  }
  headers["Content-Type"] = contentType;

  let status: number;
  let text: string;
  try {
    if (addresses) {
      // Connect to the validated addresses only; no second DNS lookup (WL-64).
      const r = await pinnedRequest(url, addresses, { method: "POST", headers, body, timeoutMs: TIMEOUT_MS, maxBytes: 4096 });
      status = r.status;
      text = r.text;
    } else {
      const res = await fetch(url, { method: "POST", headers, body, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
      status = res.status;
      text = status >= 200 && status < 300 ? "" : await res.text().catch(() => "");
      await res.body?.cancel().catch(() => {});
    }
  } catch (e) {
    const name = (e as Error).name;
    throw new SendError(name === "TimeoutError" ? "The app didn't answer within 10 seconds." : "Couldn't reach the address.", null);
  }
  if (status >= 200 && status < 300) return status;
  text = text.slice(0, 200).replace(/\s+/g, " ").trim();
  if (status >= 300 && status < 400) throw new SendError(`The address redirected (${status}); paste the final address.`, status, true);
  // 404/410: the webhook was deleted on the other side, so stop retrying it.
  const permanent = status === 404 || status === 410 || status === 401 || status === 403;
  throw new SendError(`The app answered ${status}${text ? `: ${text}` : ""}`, status, permanent);
}

/**
 * A flow's "Call a webhook" step: POST this JSON body to a public https address, with
 * the same address checks, pinning and 10-second limit as channel webhooks.
 */
export async function postWebhook(rawUrl: string, body: string, headers: Record<string, string> = {}): Promise<number> {
  const checked = checkUrl("webhook", rawUrl);
  if (!checked.ok) throw new SendError(checked.message, null, true);
  if (body.length > 64_000) throw new SendError("The body is over 64 KB.", null, true);
  const url = checked.url;
  const addresses = await assertPublic(url);
  const all = { "User-Agent": "Workloop-Automations/1", "Content-Type": "application/json", ...headers };
  let status: number;
  let text: string;
  try {
    if (addresses) {
      const r = await pinnedRequest(url, addresses, { method: "POST", headers: all, body, timeoutMs: TIMEOUT_MS, maxBytes: 4096 });
      status = r.status;
      text = r.text;
    } else {
      const res = await fetch(url, { method: "POST", headers: all, body, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
      status = res.status;
      text = status >= 200 && status < 300 ? "" : await res.text().catch(() => "");
      await res.body?.cancel().catch(() => {});
    }
  } catch (e) {
    const name = (e as Error).name;
    throw new SendError(name === "TimeoutError" ? "The app didn't answer within 10 seconds." : "Couldn't reach the address.", null);
  }
  if (status >= 200 && status < 300) return status;
  text = text.slice(0, 200).replace(/\s+/g, " ").trim();
  throw new SendError(`The app answered ${status}${text ? `: ${text}` : ""}`, status, status === 404 || status === 410);
}

/** HMAC-SHA256 over "<timestamp>.<raw body>", hex. Receivers should reject timestamps older than 5 minutes. */
export function signWebhook(secret: string, timestamp: string, body: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

/** The address links point to (see app-url.ts). */
export async function siteBase(): Promise<string> {
  return (await appUrl()) ?? "http://localhost:3000";
}

/** A short, readable reason for an unexpected error, for the delivery log. */
function errorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return (msg || "unknown error").replace(/\s+/g, " ").slice(0, 200);
}

let running: Promise<number> | null = null;

/**
 * Sends what is due in the outbox. Called after each successful write request, when the
 * delivery log is opened, and by the cron route; overlapping calls in one process share a run.
 */
export function flushNotifications(limit = 25): Promise<number> {
  if (running) return running;
  running = (async () => {
    const svc = createServiceClient();
    const { data, error } = await svc.rpc("notification_claim", { p_limit: limit });
    if (error) throw error;
    let sent = 0;
    const base = await siteBase();
    for (const row of data ?? []) {
      try {
        if (!row.url_sealed) throw new SendError("This channel has no address saved. Edit it and paste the address again.", null, true);
        let url: string;
        let secret: string | null = null;
        try {
          url = unseal(row.url_sealed);
          secret = row.signing_secret_sealed ? unseal(row.signing_secret_sealed) : null;
        } catch {
          throw new SendError("The saved address can't be read (WORKLOOP_SECRET changed?). Edit the channel and paste it again.", null, true);
        }
        const status = await deliver({ kind: row.kind as ChannelKind, url, signingSecret: secret }, row.id, row.payload as EventPayload, base);
        await svc.rpc("notification_result", { p_id: row.id, p_ok: true, p_status: status, p_error: "", p_give_up: false });
        sent++;
        track({ event: row.kind === "slack" ? "slack_message_sent" : row.kind === "teams" ? "teams_message_sent" : "webhook_delivered", source: "server" });
      } catch (e) {
        const se = e instanceof SendError ? e : new SendError(`Workloop couldn't send this: ${errorText(e)}`, null);
        if (!(e instanceof SendError)) console.error("[notify] send failed:", e);
        await svc.rpc("notification_result", { p_id: row.id, p_ok: false, p_status: se.status ?? 0, p_error: se.message, p_give_up: se.permanent });
        track({ event: "notification_delivery_failed", source: "server" });
      }
    }
    sent += await flushAppOutbox(svc, limit);
    // Notification emails ride along; they never throw.
    const { flushEmail } = await import("@/lib/server/email/deliver");
    sent += await flushEmail(limit);
    return sent;
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Queue-free send used by the "Send test" button. */
export async function sendTest(target: Target, base?: string): Promise<number> {
  return deliver(target, randomUUID(), { event: "test", test: true, actor: "Workloop", at: new Date().toISOString() }, base);
}

/** Sends queued work for the two-way chat apps (today: Intercom notes on linked tickets' status changes). */
async function flushAppOutbox(svc: ReturnType<typeof createServiceClient>, limit: number): Promise<number> {
  const { data, error } = await svc.rpc("app_outbox_claim", { p_limit: limit });
  if (error) throw error;
  if (!data?.length) return 0;
  const { loadApp } = await import("@/lib/server/chat-apps/store");
  const { addNote, link, escHtml } = await import("@/lib/server/chat-apps/intercom");
  const intercom = await loadApp("intercom");
  let sent = 0;
  for (const row of data) {
    try {
      const p = row.payload as { conversation_id: string; actor?: string; from_status?: string | null; ticket?: { key: string; title: string; status?: string | null; path: string } };
      if (row.provider !== "intercom" || row.kind !== "note" || !p.ticket) throw Object.assign(new Error("Unknown work"), { permanent: true });
      if (!intercom.enabled) throw Object.assign(new Error("Intercom is turned off in Workloop"), { permanent: true });
      const url = new URL(p.ticket.path, await siteBase()).toString();
      await addNote(
        intercom.secrets.access_token,
        intercom.config.region,
        intercom.config.admin_id,
        p.conversation_id,
        `<p>Workloop: ${link(url, `${p.ticket.key} ${p.ticket.title}`)} moved from ${escHtml(p.from_status ?? "no status")} to <b>${escHtml(p.ticket.status ?? "no status")}</b>${p.actor ? ` (by ${escHtml(p.actor)})` : ""}.</p>`,
      );
      await svc.rpc("app_outbox_result", { p_id: row.id, p_ok: true, p_error: "", p_give_up: false });
      sent++;
    } catch (e) {
      const err = e as Error & { permanent?: boolean };
      await svc.rpc("app_outbox_result", { p_id: row.id, p_ok: false, p_error: err.message ?? "Failed", p_give_up: !!err.permanent });
    }
  }
  return sent;
}

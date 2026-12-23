import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { ChatError } from "./act-as";
import { testHooksOn } from "@/lib/server/env";

/**
 * Intercom, per developers.intercom.com (Dec 2026):
 *  - Webhook notifications are JSON { type: "notification_event", topic, id, created_at, data: { item } },
 *    signed with X-Hub-Signature: "sha1=" + hex HMAC-SHA1 of the raw body keyed with the app's client secret.
 *    Intercom waits 5 seconds and retries once after a minute; "ping" arrives on every subscription.
 *  - Notes on a conversation: POST /conversations/{id}/reply with { message_type: "note", type: "admin", admin_id, body }.
 *  - GET /me returns the admin behind the access token and its app (workspace) id.
 */
export function verifyIntercom(clientSecret: string | undefined, raw: string, header: string | null): boolean {
  if (!clientSecret || !header?.startsWith("sha1=")) return false;
  const want = `sha1=${createHmac("sha1", clientSecret).update(raw).digest("hex")}`;
  return want.length === header.length && timingSafeEqual(Buffer.from(want), Buffer.from(header));
}

const BASE = { us: "https://api.intercom.io", eu: "https://api.eu.intercom.io", au: "https://api.au.intercom.io" } as const;
export type Region = keyof typeof BASE;

export async function intercomApi<T = Record<string, unknown>>(token: string | undefined, region: Region | undefined, path: string, body?: unknown): Promise<T> {
  if (!token) throw new ChatError("The Intercom access token isn't saved in Workloop yet.");
  const fake = testHooksOn() ? process.env.WORKLOOP_TEST_INTERCOM_API : undefined;
  const res = await fetch(`${fake ?? BASE[region ?? "us"] ?? BASE.us}${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "Intercom-Version": "2.11", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as T & { errors?: { message?: string }[] };
  if (!res.ok) {
    const permanent = res.status === 401 || res.status === 403 || res.status === 404;
    const e = new ChatError(`Intercom answered ${res.status}${json.errors?.[0]?.message ? `: ${json.errors[0].message}` : ""}`);
    (e as ChatError & { permanent?: boolean }).permanent = permanent;
    throw e;
  }
  return json;
}

export async function addNote(token: string | undefined, region: Region | undefined, adminId: string | null | undefined, conversationId: string, html: string) {
  if (!adminId) throw new ChatError("Workloop doesn't know which Intercom admin to post as. Save the access token again.");
  if (!/^\d{1,30}$/.test(conversationId)) throw new ChatError("Bad conversation id");
  await intercomApi(token, region, `/conversations/${conversationId}/reply`, { message_type: "note", type: "admin", admin_id: adminId, body: html });
}

const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const link = (url: string, text: string) => `<a href="${escHtml(url)}">${escHtml(text)}</a>`;
export { escHtml };

/** Text of an HTML note body. */
export function noteText(html: string | null | undefined): string {
  return (html ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

/** "workloop new [KEY] [title]" or "workloop link WL-12" at the start of a note. */
export function parseNoteCommand(text: string): { kind: "new"; project: string | null; title: string } | { kind: "link"; ref: string } | null {
  const m = /^\s*workloop\s+(new|create|link)\b\s*([\s\S]*)$/i.exec(text);
  if (!m) return null;
  const rest = m[2].trim();
  if (m[1].toLowerCase() === "link") return { kind: "link", ref: rest };
  const k = /^([A-Z][A-Z0-9]{1,5})(?:\s+|$)([\s\S]*)$/.exec(rest);
  if (k) return { kind: "new", project: k[1], title: k[2].trim() };
  return { kind: "new", project: null, title: rest };
}

export function conversationUrl(appId: string | null | undefined, conversationId: string) {
  return appId ? `https://app.intercom.com/a/inbox/${encodeURIComponent(appId)}/inbox/conversation/${encodeURIComponent(conversationId)}` : null;
}

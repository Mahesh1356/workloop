import "server-only";
import { sendNotification, type PushSubscription, type VapidKeys } from "web-push";
import { createServiceClient, type Db } from "./supabase";
import { notificationHeadline, notificationUrl, wantsKind } from "@/lib/shared/notification-prefs";

/**
 * Browser push (Web Push + VAPID).
 *
 * Env: NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
 * (generate the pair once with `npx web-push generate-vapid-keys`).
 * When the keys are not set, everything here is a no-op.
 */
export type VapidConfig = { publicKey: string; privateKey: string; subject: string };

export function vapidConfig(): VapidConfig | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:mahesh@seozial.com";
  return { publicKey, privateKey, subject };
}

export type PushSub = { id: string; endpoint: string; p256dh: string; auth: string };

/** A row from public.claim_push_batch(). */
export type PushRow = {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  entity_type: string;
  entity_id: string;
  created_at: string;
  actor_name: string | null;
  project_key: string | null;
  item_number: number | null;
  doc_space_id: string | null;
  prefs: unknown;
  subscriptions: unknown;
  changes?: string[] | null;
};

export type PushPayload = { title: string; body: string; url: string; tag: string; id: string };
export type Delivery = { sub: PushSub; payload: PushPayload };

export function pushPayload(
  row: Pick<PushRow, "id" | "kind" | "title" | "entity_type" | "entity_id" | "actor_name" | "project_key" | "item_number" | "doc_space_id" | "changes">,
): PushPayload {
  return {
    id: row.id,
    title: notificationHeadline(row.kind, row.actor_name, row.changes),
    body: row.title.slice(0, 180),
    url: notificationUrl(row),
    tag: `${row.entity_type}:${row.entity_id}`,
  };
}

function asSubs(v: unknown): PushSub[] {
  if (!Array.isArray(v)) return [];
  return v.filter(
    (s): s is PushSub =>
      !!s && typeof s === "object" && typeof (s as PushSub).endpoint === "string" && typeof (s as PushSub).p256dh === "string" && typeof (s as PushSub).auth === "string",
  );
}

/**
 * Pure: which pushes to send for a claimed batch. Respects each person's kind
 * preferences, sends one push per notification per browser, and collapses
 * several notifications about the same ticket for the same person into the
 * newest one (the service worker also replaces by tag).
 */
export function planDeliveries(rows: PushRow[]): Delivery[] {
  const newest = new Map<string, PushRow>();
  for (const r of rows) {
    if (!wantsKind(r.prefs, r.kind)) continue;
    const key = `${r.user_id}|${r.entity_type}:${r.entity_id}`;
    const cur = newest.get(key);
    if (!cur || cur.created_at < r.created_at) newest.set(key, r);
  }
  const out: Delivery[] = [];
  for (const r of newest.values()) {
    const payload = pushPayload(r);
    for (const sub of asSubs(r.subscriptions)) out.push({ sub, payload });
  }
  return out;
}

type SendResult = { ok: string[]; gone: string[]; failed: number };

async function deliver(list: Delivery[], vapid: VapidConfig): Promise<SendResult> {
  const vapidDetails: VapidKeys & { subject: string } = { subject: vapid.subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey };
  const res: SendResult = { ok: [], gone: [], failed: 0 };
  await Promise.all(
    list.map(async ({ sub, payload }) => {
      const subscription: PushSubscription = { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } };
      try {
        await sendNotification(subscription, JSON.stringify(payload), { vapidDetails, TTL: 60 * 60, urgency: "normal", timeout: 8000 });
        res.ok.push(sub.id);
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) res.gone.push(sub.id);
        else res.failed++;
      }
    }),
  );
  return res;
}

async function cleanup(db: Db, r: SendResult) {
  const jobs: PromiseLike<unknown>[] = [];
  if (r.gone.length) jobs.push(db.from("push_subscriptions").delete().in("id", r.gone));
  if (r.ok.length) jobs.push(db.from("push_subscriptions").update({ last_used_at: new Date().toISOString() }).in("id", [...new Set(r.ok)]));
  await Promise.all(jobs);
}

let running: Promise<void> | null = null;
let again = false;

/**
 * Send pushes for notifications created in the last 10 minutes that have not
 * been pushed yet (notifications fan-out: service client is allowed here).
 * One cheap RPC when nothing is pending; never throws.
 */
export async function dispatchPendingPush(): Promise<void> {
  const vapid = vapidConfig();
  if (!vapid) return;
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        const db = createServiceClient();
        const { data, error } = await db.rpc("claim_push_batch", { p_limit: 50 });
        if (error || !data?.length) break;
        const r = await deliver(planDeliveries(data as PushRow[]), vapid);
        await cleanup(db, r);
        if (data.length === 50) again = true;
      } while (again);
    } catch (e) {
      console.error("[workloop] push dispatch failed", e);
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Send a test push to every browser the caller registered (their own rows, read through RLS). */
export async function sendTestPush(db: Db, userId: string): Promise<{ sent: number; removed: number; failed: number; devices: number }> {
  const vapid = vapidConfig();
  if (!vapid) return { sent: 0, removed: 0, failed: 0, devices: 0 };
  const { data, error } = await db.from("push_subscriptions").select("id,endpoint,p256dh,auth").eq("user_id", userId);
  if (error) throw error;
  const subs = data ?? [];
  const payload: PushPayload = {
    id: `test-${Date.now()}`,
    title: "Workloop notifications are on",
    body: "You'll get a notification here when someone assigns or mentions you.",
    url: "/settings/notifications",
    tag: "workloop:test",
  };
  const r = await deliver(subs.map((sub) => ({ sub, payload })), vapid);
  await cleanup(db, r);
  return { sent: r.ok.length, removed: r.gone.length, failed: r.failed, devices: subs.length };
}

import "server-only";
import { createHmac } from "node:crypto";
import type { Db } from "@/lib/server/supabase";
import { env } from "@/lib/server/env";
import { seal, unseal } from "@/lib/server/seal";
import { DEPLOYMENTS, LISTS, SCHEMA_VERSION, VERSION_RE, type Source } from "./catalog";
import { ageBucket, aiAppFromName, percentBucket, perProjectBucket, sizeBucket, storageBucket } from "./buckets";
import { flushUsage } from "./track";
import { signedHeaders } from "./signing";

/**
 * The daily usage report (WL-55). Once a day the scheduler sends yesterday's counts and a
 * snapshot of numbers to the Workloop team. Only the fields below are sent; see
 * docs/usage-statistics.md for the full list and what is never sent.
 */

/** The Workloop team's collector. The address only; it holds no key, and nothing else is configurable. */
export const USAGE_COLLECTOR_URL = "https://telemetry.seozial.com/workloop";
export const USAGE_REPORT_URL = `${USAGE_COLLECTOR_URL}/v1/report`;
export const USAGE_REGISTER_URL = `${USAGE_COLLECTOR_URL}/v1/register`;

/**
 * Where to send. Always the Workloop collector in production; in development only,
 * WORKLOOP_USAGE_COLLECTOR_URL may point at a collector on your machine for a local check.
 */
export function collectorUrls(e: Record<string, string | undefined> = process.env): { report: string; register: string } {
  const local = e.NODE_ENV !== "production" ? e.WORKLOOP_USAGE_COLLECTOR_URL?.replace(/\/+$/, "") : undefined;
  if (local && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(local)) return { report: `${local}/v1/report`, register: `${local}/v1/register` };
  return { report: USAGE_REPORT_URL, register: USAGE_REGISTER_URL };
}

type Deployment = (typeof DEPLOYMENTS)[number];

export type UsageReport = {
  schema: number;
  installation_id: string;
  day: string;
  app: { version: string; deployment: Deployment; node_major: number | null };
  events: { source: Source; event: string; detail: string; count: number }[];
  metrics: { metric: string; detail: string; value: number }[];
};

/** What usage_snapshot returns: plain numbers, no names or text. */
export type UsageSnapshot = {
  members: number;
  active: { source: "web" | "mobile" | "ai"; d1: number; d7: number; d30: number }[];
  projects: number;
  doc_spaces: number;
  docs: number;
  forms: number;
  dashboards: number;
  tickets: number;
  files: number;
  storage_bytes: number;
  sprints_active: number;
  overdue: number;
  backlog: number;
  statuses_per_project: number;
  fields_per_project: number;
  chat_apps: string[];
  channel_kinds: string[];
  git_providers: string[];
  email_configured: boolean;
  push_configured: boolean;
  portal_enabled: boolean;
  ai_app_names: string[];
  personal_tokens: number;
  mfa_pct: number;
  email_on_pct: number;
  push_on_pct: number;
  mobile_versions: { version: string; people: number }[];
};

/**
 * A stable, random-looking id for this install, made from its own WORKLOOP_SECRET, so
 * nothing needs storing. It cannot be turned back into the secret, and it is the same for
 * every server of one install.
 */
export function installationId(secret: string, supabaseUrl = ""): string {
  // The Supabase project too, so a staging copy that reuses production's secret still gets
  // its own id (its reports would otherwise overwrite production's).
  const project = supabaseUrl.trim().toLowerCase().replace(/\/+$/, "");
  const h = createHmac("sha256", secret).update(`workloop-usage-stats-v1:${project}`).digest("hex");
  const variant = ((parseInt(h.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export function deploymentKind(e: Record<string, string | undefined> = process.env): Deployment {
  if (e.VERCEL === "1" || e.VERCEL_ENV) return "vercel";
  if (e.WORKLOOP_DEPLOYMENT === "docker" || e.DOCKER === "1") return "docker";
  return "other";
}

export function appVersion(): string {
  const v = process.env.NEXT_PUBLIC_WORKLOOP_VERSION ?? "";
  return VERSION_RE.test(v) ? v : "0.0.0";
}

const INTEGRATIONS = new Set<string>(LISTS.integration);

/** The snapshot as catalog metrics: exact people counts, everything else as ranges or flags. */
export function snapshotMetrics(s: UsageSnapshot): UsageReport["metrics"] {
  const m: UsageReport["metrics"] = [];
  const add = (metric: string, value: number, detail = "") => m.push({ metric, detail, value: Math.max(0, Math.round(value)) });
  const range = (metric: string, detail: string) => add(metric, 1, detail);

  add("members", s.members);
  for (const a of s.active) {
    add("active_users_1d", a.d1, a.source);
    add("active_users_7d", a.d7, a.source);
    add("active_users_30d", a.d30, a.source);
  }
  range("projects_total", sizeBucket(s.projects));
  range("doc_spaces_total", sizeBucket(s.doc_spaces));
  range("docs_total", sizeBucket(s.docs));
  range("forms_total", sizeBucket(s.forms));
  range("dashboards_total", sizeBucket(s.dashboards));
  range("tickets_total", sizeBucket(s.tickets));
  range("files_total", sizeBucket(s.files));
  range("storage_used", storageBucket(s.storage_bytes));
  range("sprints_active", sizeBucket(s.sprints_active));
  range("overdue_tickets", sizeBucket(s.overdue));
  range("backlog_size", sizeBucket(s.backlog));
  range("statuses_per_project", perProjectBucket(s.statuses_per_project));
  range("custom_fields_per_project", perProjectBucket(s.fields_per_project));

  const integrations = new Set([...s.chat_apps, ...s.channel_kinds, ...s.git_providers]);
  if (s.email_configured) integrations.add("email");
  if (s.push_configured) integrations.add("push");
  for (const i of integrations) if (INTEGRATIONS.has(i)) add("integration_enabled", 1, i);

  const apps = new Map<string, number>();
  for (const name of s.ai_app_names) {
    const app = aiAppFromName(name);
    apps.set(app, (apps.get(app) ?? 0) + 1);
  }
  if (s.personal_tokens > 0) apps.set("personal_token", s.personal_tokens);
  for (const [app, n] of apps) add("ai_apps_connected", n, app);

  add("ai_connected", apps.size ? 1 : 0);
  add("email_configured", s.email_configured ? 1 : 0);
  add("push_configured", s.push_configured ? 1 : 0);
  add("portal_enabled", s.portal_enabled ? 1 : 0);
  range("mfa_users", percentBucket(s.mfa_pct));
  range("email_notifications_on", percentBucket(s.email_on_pct));
  range("push_notifications_on", percentBucket(s.push_on_pct));
  for (const v of s.mobile_versions) if (VERSION_RE.test(v.version)) add("mobile_app_version", v.people, v.version);
  return m;
}

/** The exact report for one UTC day: what Settings previews and what the scheduler sends. */
export async function buildReport(db: Db, day: string, secret: string): Promise<UsageReport> {
  const [counters, snapshot, setup] = await Promise.all([
    db.from("usage_counters").select("source,event,detail,count").eq("day", day),
    db.rpc("usage_snapshot", { p_day: day }),
    db.from("workspace_settings").select("created_at").eq("id", 1).maybeSingle(),
  ]);
  if (counters.error) throw new Error(`usage counters: ${counters.error.message}`);
  if (snapshot.error) throw new Error(`usage snapshot: ${snapshot.error.message}`);
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  return {
    schema: SCHEMA_VERSION,
    installation_id: installationId(secret, env.supabaseUrl ?? ""),
    day,
    app: { version: appVersion(), deployment: deploymentKind(), node_major: Number.isFinite(nodeMajor) ? nodeMajor : null },
    events: (counters.data ?? [])
      .map((c) => ({ source: c.source as Source, event: c.event, detail: c.detail, count: Number(c.count) }))
      .filter((e) => e.count > 0),
    metrics: [
      ...snapshotMetrics(snapshot.data as unknown as UsageSnapshot),
      // How long ago the workspace was set up, so existing installs are not counted as new.
      ...(setup.data?.created_at ? [{ metric: "install_age", detail: ageBucket(setup.data.created_at, day), value: 1 }] : []),
    ],
  };
}

/**
 * This install's signing key. Uses the stored one, or registers once with the collector and
 * stores the key sealed. `fresh` forces a new registration (after the collector refused the
 * signature). Throws when the collector can't be reached, so the caller retries later.
 */
async function installKey(db: Db, fetchFn: typeof fetch, id: string, stored: string | null, fresh: boolean): Promise<string> {
  if (stored && !fresh) {
    try {
      return unseal(stored);
    } catch {
      /* WORKLOOP_SECRET changed or the value is damaged: register again */
    }
  }
  const res = await fetchFn(collectorUrls().register, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ installation_id: id }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`collector registration answered ${res.status}`);
  const body = (await res.json().catch(() => null)) as { key?: unknown } | null;
  if (typeof body?.key !== "string" || body.key.length < 20) throw new Error("collector registration gave no key");
  const saved = await db
    .from("workspace_settings")
    .update({ usage_stats_key: seal(body.key) })
    .eq("id", 1);
  if (saved.error) console.error("[usage] could not store the install key:", saved.error.message);
  return body.key;
}

export type SendState = { enabled: boolean; lastSent: string | null; nextTryAt: string | null; attempts: number };

/** Should the scheduler send now? Pure, so it is unit-tested. */
export function shouldSend(s: SendState, today: string, now: Date): boolean {
  if (!s.enabled) return false;
  if (s.lastSent && s.lastSent >= today) return false;
  if (s.nextTryAt && new Date(s.nextTryAt) > now) return false;
  return true;
}

/** Wait after a failed send: 15 minutes, 1 hour, 4 hours, then a day. */
export function retryDelayMs(attempts: number): number {
  return [15 * 60_000, 60 * 60_000, 4 * 60 * 60_000][attempts - 1] ?? 24 * 60 * 60_000;
}

const dayOf = (d: Date) => d.toISOString().slice(0, 10);
const daysBefore = (now: Date, n: number) => dayOf(new Date(now.getTime() - n * 86_400_000));

/** At most this long per run, so statistics never keep a server function busy. */
const SEND_BUDGET_MS = 25_000;

/** The collector takes reports for the last 7 days only, so older counts can never be sent. */
export const MAX_REPORT_AGE_DAYS = 7;

/**
 * Never send from a test build (CI runs a production build with WORKLOOP_E2E=1) or where the
 * host asked for no tracking with the common DO_NOT_TRACK=1 setting (staging copies, CI).
 * Counting still happens, so Settings → Privacy shows the same preview.
 */
export function sendingBlocked(e: NodeJS.ProcessEnv = process.env): boolean {
  return e.WORKLOOP_E2E === "1" || /^(1|true|yes)$/i.test(e.DO_NOT_TRACK ?? "");
}

/**
 * Days to send, oldest first: every earlier day still holding counts, plus yesterday.
 * A run on day T sends every day before T, so days before `lastSent` went out already and
 * are never sent again: the collector replaces a day's report, so a second send would wipe it.
 */
export function daysToSend(counterDays: string[], now: Date, lastSent: string | null = null): string[] {
  const today = dayOf(now);
  const oldest = daysBefore(now, MAX_REPORT_AGE_DAYS);
  const notSent = (d: string) => !lastSent || d >= lastSent;
  const days = new Set(counterDays.filter((d) => d < today && d >= oldest && notSent(d)));
  const yesterday = daysBefore(now, 1);
  if (notSent(yesterday)) days.add(yesterday);
  return [...days].sort();
}

/**
 * Counts that landed on a day already sent (a write racing midnight) move onto today, so they
 * go out with tomorrow's report instead of replacing the day the collector already has.
 */
async function moveLateCounts(db: Db, lastSent: string | null): Promise<void> {
  if (!lastSent) return;
  try {
    const { data, error } = await db.from("usage_counters").select("day,source,event,detail,count").lt("day", lastSent);
    if (error || !data?.length) return;
    const events = data.map((r) => ({ source: r.source, event: r.event, detail: r.detail || null, count: r.count }));
    const moved = await db.rpc("usage_track", { p_events: events, p_active: [] });
    if (moved.error) return;
    await db.from("usage_counters").delete().lt("day", lastSent);
  } catch (e) {
    console.error("[usage] could not move late counts:", e instanceof Error ? e.message : e);
  }
}

/**
 * Called by the 2-minute scheduler. Once a day, while statistics are on, it sends every
 * day not sent yet (oldest first). A day's counts are deleted only after the collector
 * confirmed that day; on any failure nothing is deleted and it tries again later
 * (15 minutes, 1 hour, 4 hours, then daily). Only counts too old for the collector to
 * accept (over 7 days) are dropped. Never throws.
 */
export async function sendUsageStats({
  db,
  fetchFn = fetch,
  now = new Date(),
  force = false,
}: {
  db: Db;
  fetchFn?: typeof fetch;
  now?: Date;
  /** Send now even if already sent today or waiting after a failure (the send-now script). */
  force?: boolean;
}): Promise<"sent" | "skipped" | "off" | "retry"> {
  let state: SendState;
  let storedKey: string | null;
  try {
    const { data, error } = await db
      .from("workspace_settings")
      .select("usage_stats_enabled,usage_stats_last_sent,usage_stats_next_try_at,usage_stats_attempts,usage_stats_key")
      .eq("id", 1)
      .single();
    if (error || !data) return "skipped";
    storedKey = data.usage_stats_key;
    state = {
      enabled: data.usage_stats_enabled,
      lastSent: data.usage_stats_last_sent,
      nextTryAt: data.usage_stats_next_try_at,
      attempts: data.usage_stats_attempts,
    };
  } catch (e) {
    console.error("[usage] could not read settings:", e instanceof Error ? e.message : e);
    return "skipped";
  }
  if (!state.enabled) return "off";
  if (sendingBlocked()) return "skipped";

  await flushUsage(db);
  const today = dayOf(now);
  const secret = env.workloopSecret;
  if (!secret || !(force ? state.enabled : shouldSend(state, today, now))) return "skipped";

  try {
    await db.rpc("usage_clear", { p_before: daysBefore(now, MAX_REPORT_AGE_DAYS) });
    await moveLateCounts(db, state.lastSent);
    const { data: rows, error } = await db.from("usage_counters").select("day").lt("day", today);
    if (error) throw new Error(`usage counters: ${error.message}`);
    const id = installationId(secret, env.supabaseUrl ?? "");
    let key = await installKey(db, fetchFn, id, storedKey, false);
    let registeredAgain = false;
    // A time budget for one run: days not sent by then simply wait for the next run.
    const deadline = Date.now() + SEND_BUDGET_MS;
    for (const day of daysToSend(
      (rows ?? []).map((r) => r.day),
      now,
      state.lastSent,
    )) {
      if (Date.now() > deadline) break;
      const report = await buildReport(db, day, secret);
      const body = JSON.stringify(report);
      const post = (k: string) =>
        fetchFn(collectorUrls().report, { method: "POST", headers: signedHeaders(k, body), body, signal: AbortSignal.timeout(10_000) });
      let res = await post(key);
      if (res.status === 401 && !registeredAgain) {
        // Key missing on their side or changed (e.g. a new master secret): get it again, once.
        registeredAgain = true;
        key = await installKey(db, fetchFn, id, null, true);
        res = await post(key);
      }
      if (!res.ok) throw new Error(`collector answered ${res.status} for ${day}`);
      // Confirmed: only now remove that day's counts.
      const del = await db.from("usage_counters").delete().eq("day", day);
      if (del.error) console.error("[usage] sent, but could not clear", day, del.error.message);
    }
    await db.from("workspace_settings").update({ usage_stats_last_sent: today, usage_stats_attempts: 0, usage_stats_next_try_at: null }).eq("id", 1);
    return "sent";
  } catch (e) {
    console.error("[usage] report not sent, will retry:", e instanceof Error ? e.message : e);
    try {
      const attempts = state.attempts + 1;
      await db
        .from("workspace_settings")
        .update({ usage_stats_attempts: attempts, usage_stats_next_try_at: new Date(now.getTime() + retryDelayMs(attempts)).toISOString() })
        .eq("id", 1);
    } catch {
      /* the next run tries again anyway */
    }
    return "retry";
  }
}

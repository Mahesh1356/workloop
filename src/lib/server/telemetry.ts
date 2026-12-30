import { randomUUID } from "node:crypto";
import type { Db } from "./supabase";

/**
 * WL-55: anonymous usage telemetry.
 *
 * Privacy rules, enforced by construction:
 * - On by default (maintainer decision); an admin can turn it off in Settings.
 *   WORKLOOP_TELEMETRY_DISABLED=1 kills it completely regardless of the setting.
 * - The payload is built from an allowlist only: a random install ID, the app
 *   version, deployment kind, member count and daily feature *counts*.
 * - Never ticket titles/descriptions/comments/docs/form answers, AI prompts,
 *   names, emails, keys or tokens. buildPayload() drops everything else, and
 *   the collector re-validates with the same allowlist before storing.
 * - One summary a day, sent by the existing 2-minute scheduler with retry.
 */

export const TELEMETRY_FEATURES = [
  "board_views",
  "tickets_created",
  "sprints_created",
  "docs_created",
  "forms_created",
  "dashboards_created",
  "widgets_created",
  "mcp_requests",
  "integrations_on",
  "errors",
] as const;
export type TelemetryFeature = (typeof TELEMETRY_FEATURES)[number];

export type TelemetryPayload = {
  installation_id: string;
  day: string;
  version: string;
  deployment: "vercel" | "docker" | "other";
  member_count: number;
  features: Record<TelemetryFeature, number>;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const VERSION_RE = /^[0-9A-Za-z.+-]{1,32}$/;

function count(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.floor(n), 1_000_000_000);
}

/** Env kill switch: WORKLOOP_TELEMETRY_DISABLED=1 (or true/yes) stops everything. */
export function telemetryKillSwitch(env: Record<string, string | undefined> = process.env): boolean {
  const v = env.WORKLOOP_TELEMETRY_DISABLED?.trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

export function deploymentKind(env: Record<string, string | undefined> = process.env): TelemetryPayload["deployment"] {
  if (env.VERCEL === "1" || env.VERCEL_ENV) return "vercel";
  if (env.WORKLOOP_DEPLOYMENT === "docker" || env.DOCKER === "1") return "docker";
  return "other";
}

/**
 * Build the exact payload that would be sent. Allowlist-only: any extra field
 * in the input (titles, names, emails, prompts...) is dropped, counts are
 * coerced to non-negative integers.
 */
export function buildPayload(input: {
  installationId: string;
  day: string;
  version: string;
  deployment: string;
  memberCount: unknown;
  features?: Partial<Record<string, unknown>> | null;
}): TelemetryPayload {
  const features = {} as Record<TelemetryFeature, number>;
  for (const f of TELEMETRY_FEATURES) features[f] = count(input.features?.[f]);
  return {
    installation_id: UUID_RE.test(input.installationId) ? input.installationId : randomUUID(),
    day: DAY_RE.test(input.day) ? input.day : new Date().toISOString().slice(0, 10),
    version: VERSION_RE.test(input.version) ? input.version : "unknown",
    deployment: input.deployment === "vercel" || input.deployment === "docker" ? input.deployment : "other",
    member_count: count(input.memberCount),
    features,
  };
}

/** Collector-side validation: returns a clean payload or null. Extra fields are dropped. */
export function validateCollectorPayload(raw: unknown): TelemetryPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.installation_id !== "string" || !UUID_RE.test(r.installation_id)) return null;
  if (typeof r.day !== "string" || !DAY_RE.test(r.day)) return null;
  if (typeof r.version !== "string" || !VERSION_RE.test(r.version)) return null;
  return buildPayload({
    installationId: r.installation_id,
    day: r.day,
    version: r.version,
    deployment: typeof r.deployment === "string" ? r.deployment : "other",
    memberCount: r.member_count,
    features: (r.features && typeof r.features === "object" ? r.features : {}) as Record<string, unknown>,
  });
}

/** Where daily summaries go. Self-hosters can point this at their own collector. */
export function collectorUrl(env: Record<string, string | undefined> = process.env): string {
  return env.WORKLOOP_TELEMETRY_URL?.trim() || "https://workloop-two.vercel.app/api/v1/telemetry/collect";
}

export type TelemetryState = {
  enabled: boolean;
  killSwitch: boolean;
  installationId: string | null;
  lastSentDay: string | null;
  nextAttemptAt: string | null;
  attempts: number;
};

/** Should the scheduler try to send now? Pure, so it is unit-tested. */
export function shouldSend(state: TelemetryState, today: string, now = new Date()): boolean {
  if (state.killSwitch || !state.enabled) return false;
  if (state.lastSentDay && state.lastSentDay >= today) return false;
  if (state.nextAttemptAt && new Date(state.nextAttemptAt) > now) return false;
  return true;
}

/** Retry backoff after a failed send: 15m, 1h, 4h, then daily. */
export function retryDelayMs(attempts: number): number {
  if (attempts >= 3) return 24 * 60 * 60_000;
  return [15 * 60_000, 60 * 60_000, 4 * 60 * 60_000][Math.max(attempts, 0)] ?? 24 * 60 * 60_000;
}

async function tableCount(db: Db, table: string, dayStart: string, dayEnd: string): Promise<number> {
  // Counts only — no row content ever leaves this function.
  const { count: n } = await db
    .from(table as never)
    .select("*", { count: "exact", head: true })
    .gte("created_at", dayStart)
    .lt("created_at", dayEnd);
  return n ?? 0;
}

/**
 * Widgets created that day. Widgets are a JSON array on each dashboard (no
 * widgets table, no per-widget timestamp), so this counts the widgets on
 * dashboards created that day. Widgets added later to an older dashboard are
 * not captured — an accepted undercount for a usage signal.
 */
async function widgetsCreated(db: Db, start: string, end: string): Promise<number> {
  try {
    const { data } = await db.from("dashboards").select("widgets").gte("created_at", start).lt("created_at", end);
    return (data ?? []).reduce((sum, d) => sum + (Array.isArray(d.widgets) ? d.widgets.length : 0), 0);
  } catch {
    return 0;
  }
}

/** Daily feature counts for one UTC day, derived from counts + local counters. */
export async function collectCounts(db: Db, day: string): Promise<Record<TelemetryFeature, number>> {
  const start = `${day}T00:00:00.000Z`;
  const end = new Date(new Date(start).getTime() + 86_400_000).toISOString();
  const [tickets, sprints, docs, forms, dashboards, widgets, counters, integrations] = await Promise.all([
    tableCount(db, "work_items", start, end),
    tableCount(db, "sprints", start, end),
    tableCount(db, "docs", start, end),
    tableCount(db, "forms", start, end),
    tableCount(db, "dashboards", start, end).catch(() => 0),
    widgetsCreated(db, start, end),
    db.from("telemetry_counters").select("feature,count").eq("day", day),
    db.from("notification_channels").select("*", { count: "exact", head: true }),
  ]);
  const local = new Map((counters.data ?? []).map((c) => [c.feature, Number(c.count)]));
  return {
    board_views: local.get("board_views") ?? 0,
    tickets_created: tickets,
    sprints_created: sprints,
    docs_created: docs,
    forms_created: forms,
    dashboards_created: dashboards,
    widgets_created: widgets,
    mcp_requests: local.get("mcp_requests") ?? 0,
    integrations_on: integrations.count ?? 0,
    errors: local.get("errors") ?? 0,
  };
}

export async function telemetryState(db: Db): Promise<TelemetryState & { version: number }> {
  const { data } = await db
    .from("workspace_settings")
    .select("telemetry_enabled,telemetry_install_id,telemetry_last_sent_day,telemetry_next_attempt_at,telemetry_attempts,version")
    .eq("id", 1)
    .single();
  return {
    enabled: !!data?.telemetry_enabled,
    killSwitch: telemetryKillSwitch(),
    installationId: data?.telemetry_install_id ?? null,
    lastSentDay: data?.telemetry_last_sent_day ?? null,
    nextAttemptAt: data?.telemetry_next_attempt_at ?? null,
    attempts: data?.telemetry_attempts ?? 0,
    version: data?.version ?? 1,
  };
}

/** The exact payload for a day — used for the Settings preview and the daily send. */
export async function payloadForDay(db: Db, day: string, installationId: string): Promise<TelemetryPayload> {
  const [{ count: members }, features] = await Promise.all([
    db.from("profiles").select("*", { count: "exact", head: true }).is("deactivated_at", null),
    collectCounts(db, day),
  ]);
  return buildPayload({
    installationId,
    day,
    version: process.env.NEXT_PUBLIC_WORKLOOP_VERSION || "0.3.7",
    deployment: deploymentKind(),
    memberCount: members ?? 0,
    features,
  });
}

export type SendDeps = {
  db: Db;
  fetchFn?: typeof fetch;
  now?: Date;
  env?: Record<string, string | undefined>;
};

/**
 * Called by the 2-minute scheduler. Sends yesterday's summary once a day when
 * enabled (default on); sends nothing when off or kill-switched; retries with backoff.
 * Returns "sent" | "skipped" | "retry".
 */
export async function flushTelemetry({ db, fetchFn = fetch, now = new Date(), env = process.env }: SendDeps): Promise<string> {
  if (telemetryKillSwitch(env)) return "skipped";
  const state = await telemetryState(db);
  const today = now.toISOString().slice(0, 10);
  if (!shouldSend(state, today, now)) return "skipped";

  let installId = state.installationId;
  if (!installId) {
    installId = randomUUID();
    await db.from("workspace_settings").update({ telemetry_install_id: installId }).eq("id", 1);
  }
  const yesterday = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
  const payload = await payloadForDay(db, yesterday, installId);
  try {
    const res = await fetchFn(collectorUrl(env), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`collector ${res.status}`);
    await db
      .from("workspace_settings")
      .update({ telemetry_last_sent_day: today, telemetry_attempts: 0, telemetry_next_attempt_at: null })
      .eq("id", 1);
    return "sent";
  } catch {
    const attempts = state.attempts + 1;
    await db
      .from("workspace_settings")
      .update({
        telemetry_attempts: attempts,
        telemetry_next_attempt_at: new Date(now.getTime() + retryDelayMs(attempts)).toISOString(),
      })
      .eq("id", 1);
    return "retry";
  }
}

/** Count one board view / MCP request / server error locally. No-op when telemetry is off. */
export async function incrementTelemetry(db: Db, feature: "board_views" | "mcp_requests" | "errors"): Promise<void> {
  try {
    if (telemetryKillSwitch()) return;
    const { data } = await db.from("workspace_settings").select("telemetry_enabled").eq("id", 1).single();
    if (!data?.telemetry_enabled) return;
    await db.rpc("telemetry_increment", { p_feature: feature });
  } catch {
    // Counting must never break the request it counts.
  }
}

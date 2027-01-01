import "server-only";
import type { Json } from "@/lib/db/types";
import { graphSchema, triggerOf, type TriggerSpec } from "@/lib/shared/automations/graph";
import { createServiceClient, type Db } from "@/lib/server/supabase";
import { siteBase } from "@/lib/server/notify/send";
import { applyWql, compileWql } from "@/lib/server/wql";
import { addDays, dayIn, type RunContext } from "./context";
import type { Rule } from "./engine";

/**
 * The 2-minute tick (called by the cron route): time triggers (due soon, overdue,
 * stuck, schedules), personal due date reminders and, once a day, the log clean-up.
 * Each time trigger fires once per flow, ticket and slot (automation_fired), so a
 * missed tick never sends twice and a late tick still catches up within the hour.
 */

const TIME_KINDS = ["due.soon", "item.overdue", "item.stale", "schedule"];
const MAX_TICKETS_PER_RULE = 200;

function validTz(tz: string | null | undefined): string {
  if (!tz) return "UTC";
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return tz;
  } catch {
    return "UTC";
  }
}

/** The wall clock in a time zone. */
function clock(tz: string, d = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), minute: Number(parts.minute), weekday };
}

/** The schedule slot due now (or in the last hour), or null. */
export function scheduleSlot(t: TriggerSpec, tz: string, now = new Date()): string | null {
  const c = clock(tz, now);
  if (t.every === "hour") return `h:${c.day}T${String(c.hour).padStart(2, "0")}`;
  const [hh, mm] = (t.time ?? "09:00").split(":").map(Number);
  const minutes = c.hour * 60 + c.minute;
  const at = hh * 60 + mm;
  if (minutes < at || minutes >= at + 60) return null; // only within the hour after the time
  if (t.every === "weekday" && (c.weekday === 0 || c.weekday === 6)) return null;
  if (t.every === "week" && c.weekday !== (t.weekday ?? 1)) return null;
  return `s:${c.day}`;
}

async function fire(svc: Db, ruleId: string, itemId: string | null, slot: string): Promise<boolean> {
  const r = await svc.from("automation_fired").insert({ rule_id: ruleId, item_id: itemId ?? "00000000-0000-0000-0000-000000000000", slot }).select("rule_id");
  return !r.error && (r.data ?? []).length > 0;
}

export async function tick(): Promise<{ started: number; reminders: number }> {
  const svc = createServiceClient();
  const { startRun } = await import("./engine");
  let started = 0;
  const ws = await svc.from("workspace_settings").select("automations_enabled,automations_tick_at").eq("id", 1).maybeSingle();
  const settings = ws.data as { automations_enabled: boolean; automations_tick_at: string | null } | null;

  // Personal due date reminders (their own switch; not a flow).
  const rem = await svc.rpc("due_reminders_run", { p_limit: 500 });
  const reminders = Number(rem.data ?? 0);

  // Once a day: old run logs go, as the workspace setting says.
  if (!settings?.automations_tick_at || Date.now() - Date.parse(settings.automations_tick_at) > 24 * 3600_000) {
    await svc.rpc("automation_cleanup");
    await svc.from("workspace_settings").update({ automations_tick_at: new Date().toISOString() }).eq("id", 1);
  }
  if (settings?.automations_enabled === false) return { started, reminders };

  const rules = await svc
    .from("automation_rules")
    .select("id,project_id,name,enabled,trigger_kind,graph,version,created_by,health,busy_notified_at,loop_notified_at,project:projects(automations_paused,deleted_at,archived_at,key)")
    .eq("enabled", true)
    .in("trigger_kind", TIME_KINDS);
  if (rules.error) throw rules.error;
  const creators = [...new Set((rules.data ?? []).map((r) => r.created_by).filter(Boolean))] as string[];
  const tzs = new Map<string, string>();
  if (creators.length) {
    const p = await svc.from("profiles").select("user_id,time_zone").in("user_id", creators);
    for (const x of p.data ?? []) tzs.set(x.user_id, validTz(x.time_zone));
  }
  const base = await siteBase();

  for (const raw of rules.data ?? []) {
    const proj = (raw as unknown as { project: { automations_paused: boolean; deleted_at: string | null; archived_at: string | null; key: string } | null }).project;
    if (!proj || proj.automations_paused || proj.deleted_at || proj.archived_at) continue;
    const g = graphSchema.safeParse(raw.graph);
    if (!g.success) continue;
    const rule = { ...(raw as unknown as Rule), graph: g.data };
    const t = triggerOf(g.data);
    if (!t) continue;
    const tz = validTz(t.timeZone ?? (rule.created_by ? tzs.get(rule.created_by) : null));
    const today = dayIn(tz);
    const ctxBase: RunContext = { flow: { name: rule.name }, trigger: { kind: t.kind, actorKind: "system" } };
    try {
      const open = () => svc.from("work_item_list").select("id,due_date,updated_at,status_id,key,title").eq("project_id", rule.project_id).is("deleted_at", null).neq("status_category", "done");
      if (t.kind === "due.soon" && t.before) {
        let items: { id: string; due_date: string | null }[] = [];
        if (t.before.unit === "days") {
          const r = await open().gte("due_date", today).lte("due_date", addDays(today, t.before.amount)).limit(MAX_TICKETS_PER_RULE);
          items = r.data ?? [];
        } else {
          // Hours before the end of the due day (in the flow's time zone).
          const horizon = new Date(Date.now() + t.before.amount * 3600_000);
          const r = await open().gte("due_date", today).lte("due_date", dayIn(tz, horizon)).limit(MAX_TICKETS_PER_RULE);
          items = (r.data ?? []).filter((i) => !!i.due_date && endOfDay(i.due_date, tz) - t.before!.amount * 3600_000 <= Date.now());
        }
        for (const i of items) if (await fire(svc, rule.id, i.id, `due:${i.due_date}`)) started += +!!(await startRun(svc, rule, { itemId: i.id, ctx: ctxBase, source: "tick" }));
      } else if (t.kind === "item.overdue") {
        const r = await open().lt("due_date", today).limit(MAX_TICKETS_PER_RULE);
        for (const i of r.data ?? []) if (await fire(svc, rule.id, i.id, `overdue:${i.due_date}`)) started += +!!(await startRun(svc, rule, { itemId: i.id, ctx: ctxBase, source: "tick" }));
      } else if (t.kind === "item.stale" && t.days) {
        let q = open().lt("updated_at", new Date(Date.now() - t.days * 86400_000).toISOString());
        if (t.statusIds?.length) q = q.in("status_id", t.statusIds);
        const r = await q.limit(MAX_TICKETS_PER_RULE);
        for (const i of r.data ?? []) if (await fire(svc, rule.id, i.id, `stale:${i.updated_at}`)) started += +!!(await startRun(svc, rule, { itemId: i.id, ctx: ctxBase, source: "tick" }));
      } else if (t.kind === "schedule") {
        const slot = scheduleSlot(t, tz);
        if (!slot) continue;
        if (!t.wql?.trim()) {
          if (await fire(svc, rule.id, null, slot)) started += +!!(await startRun(svc, rule, { itemId: null, ctx: ctxBase, source: "schedule" }));
          continue;
        }
        if (!(await fire(svc, rule.id, null, slot))) continue;
        const compiled = await compileWql(svc, t.wql, { userId: rule.created_by ?? "00000000-0000-0000-0000-000000000000", timeZone: tz, projectIds: [rule.project_id] });
        const r = await applyWql(svc.from("work_item_list").select("id,key,title,number,project_key").eq("project_id", rule.project_id).is("deleted_at", null), compiled).limit(MAX_TICKETS_PER_RULE);
        const list = (r.data ?? []) as { id: string; key: string; title: string; number: number; project_key: string }[];
        if (t.perTicket) {
          for (const i of list) started += +!!(await startRun(svc, rule, { itemId: i.id, ctx: ctxBase, source: "schedule" }));
        } else {
          const lines = list.slice(0, 50).map((i) => `- ${i.key} ${i.title} (${new URL(`/p/${i.project_key}/items/${i.number}`, base)})`);
          if (list.length > 50) lines.push(`…and ${list.length - 50} more`);
          started += +!!(await startRun(svc, rule, { itemId: null, ctx: { ...ctxBase, schedule: { count: list.length, list: lines.join("\n") || "(none)" } }, source: "schedule" }));
        }
      }
    } catch (e) {
      console.error(`[automations] tick for flow ${rule.id} failed:`, e);
      await svc.from("automation_rules").update({ health: "error", health_detail: { message: (e as Error).message ?? "Time trigger failed", at: new Date().toISOString() } as unknown as Json }).eq("id", rule.id);
    }
  }
  return { started, reminders };
}

/** The end of a day (midnight after it) in a time zone, as epoch ms. */
function endOfDay(day: string, tz: string): number {
  const next = addDays(day, 1);
  // Find the UTC moment when that zone reaches next-day 00:00 (two passes handle offsets).
  let guess = Date.parse(`${next}T00:00:00Z`);
  for (let i = 0; i < 2; i++) {
    const c = clock(tz, new Date(guess));
    const shownMs = Date.parse(`${c.day}T${String(c.hour).padStart(2, "0")}:${String(c.minute).padStart(2, "0")}:00Z`);
    guess += Date.parse(`${next}T00:00:00Z`) - shownMs;
  }
  return guess;
}

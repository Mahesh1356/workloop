import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { env } from "@/lib/server/env";
import type { Db } from "@/lib/server/supabase";

/**
 * What a run knows about its ticket and project, and the smart values ({{ticket.key}} …)
 * texts in a flow can use.
 */

/**
 * A service client whose writes are labelled as this flow (history shows "Workloop ·
 * flow name") and carry the run, so a change that starts another flow can be traced
 * back for loop finding. The database reads these headers only for service requests.
 */
export function flowClient(ruleId: string, runId: string): Db {
  return createClient<Database>(env.supabaseUrl!, env.supabaseSecretKey!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { "x-wl-rule": ruleId, "x-wl-run": runId } },
  });
}

export type Ticket = {
  id: string;
  key: string;
  number: number;
  title: string;
  description: string;
  project_id: string;
  project_key: string;
  project_name: string;
  status_id: string;
  status_name: string;
  category: "todo" | "in_progress" | "done";
  priority: string;
  type_id: string;
  assignee_id: string | null;
  assignee_name: string | null;
  reporter_id: string | null;
  reporter_name: string | null;
  label_ids: string[];
  label_names: string[];
  sprint_id: string | null;
  milestone_id: string | null;
  parent_id: string | null;
  due_date: string | null;
  start_date: string | null;
  story_points: number | null;
  estimate_hours: number | null;
  is_blocked: boolean;
  updated_at: string;
  version: number;
  custom: Record<string, unknown>;
  deleted: boolean;
};

export type Project = { id: string; key: string; name: string; lead_id: string | null };

export async function loadProject(svc: Db, projectId: string): Promise<Project | null> {
  const r = await svc.from("projects").select("id,key,name,lead_id").eq("id", projectId).maybeSingle();
  if (r.error) throw r.error;
  return r.data;
}

/** The ticket as a flow sees it right now (null when it's gone). */
export async function loadTicket(svc: Db, itemId: string): Promise<Ticket | null> {
  const r = await svc
    .from("work_items")
    .select(
      "id,number,title,description_text,project_id,status_id,priority,type_id,assignee_id,reporter_id,sprint_id,milestone_id,parent_id,due_date,start_date,story_points,estimate_hours,is_blocked,updated_at,version,deleted_at," +
        "project:projects(key,name),status:statuses(name,category),labels:work_item_labels(label_id,label:labels(name)),custom:custom_field_values(field_id,value)",
    )
    .eq("id", itemId)
    .maybeSingle();
  if (r.error) throw r.error;
  const w = r.data as unknown as {
    id: string; number: number; title: string; description_text: string | null; project_id: string; status_id: string; priority: string; type_id: string;
    assignee_id: string | null; reporter_id: string | null; sprint_id: string | null; milestone_id: string | null; parent_id: string | null;
    due_date: string | null; start_date: string | null; story_points: number | null; estimate_hours: number | null; is_blocked: boolean;
    updated_at: string; version: number; deleted_at: string | null;
    project: { key: string; name: string } | null; status: { name: string; category: Ticket["category"] } | null;
    labels: { label_id: string; label: { name: string } | null }[]; custom: { field_id: string; value: unknown }[];
  } | null;
  if (!w) return null;
  const ids = [w.assignee_id, w.reporter_id].filter(Boolean) as string[];
  const names = new Map<string, string>();
  if (ids.length) {
    const p = await svc.from("profiles").select("user_id,display_name").in("user_id", ids);
    for (const x of p.data ?? []) names.set(x.user_id, x.display_name);
  }
  return {
    id: w.id,
    key: `${w.project?.key ?? "?"}-${w.number}`,
    number: w.number,
    title: w.title,
    description: w.description_text ?? "",
    project_id: w.project_id,
    project_key: w.project?.key ?? "",
    project_name: w.project?.name ?? "",
    status_id: w.status_id,
    status_name: w.status?.name ?? "",
    category: w.status?.category ?? "todo",
    priority: w.priority,
    type_id: w.type_id,
    assignee_id: w.assignee_id,
    assignee_name: w.assignee_id ? (names.get(w.assignee_id) ?? null) : null,
    reporter_id: w.reporter_id,
    reporter_name: w.reporter_id ? (names.get(w.reporter_id) ?? null) : null,
    label_ids: w.labels.map((l) => l.label_id),
    label_names: w.labels.map((l) => l.label?.name ?? ""),
    sprint_id: w.sprint_id,
    milestone_id: w.milestone_id,
    parent_id: w.parent_id,
    due_date: w.due_date,
    start_date: w.start_date,
    story_points: w.story_points,
    estimate_hours: w.estimate_hours,
    is_blocked: w.is_blocked,
    updated_at: w.updated_at,
    version: w.version,
    custom: Object.fromEntries(w.custom.map((c) => [c.field_id, c.value])),
    deleted: !!w.deleted_at,
  };
}

/** What smart values read from. Kept on the run between steps. */
export type RunContext = {
  flow?: { name: string };
  trigger?: { kind: string; userId?: string | null; userName?: string | null; actorKind?: string; changes?: Record<string, unknown> };
  comment?: { text: string };
  sprint?: { id: string; name: string };
  approval?: { decision: string; note: string; by: string };
  webhook?: { body: unknown };
  schedule?: { count: number; list: string };
  waits?: Record<string, string>;
  rr?: number;
};

type Format = "text" | "markdown" | "json";

/** Dates as YYYY-MM-DD in a time zone. */
export function dayIn(tz: string, d = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Replace {{…}} with values. Unknown names stay as they are, so a typo is visible in
 * the result instead of silently vanishing. Values are made safe for where they go:
 * JSON strings are escaped, Markdown special characters are escaped.
 */
export function renderSmart(
  text: string,
  v: { ticket: Ticket | null; project: Project | null; ctx: RunContext; baseUrl: string; timeZone: string },
  format: Format = "text",
): string {
  const today = dayIn(v.timeZone);
  const t = v.ticket;
  const url = t ? new URL(`/p/${t.project_key}/items/${t.number}`, v.baseUrl).toString() : "";
  const values: Record<string, string | null | undefined> = {
    "ticket.key": t?.key,
    "ticket.title": t?.title,
    "ticket.url": url,
    "ticket.status": t?.status_name,
    "ticket.priority": t?.priority,
    "ticket.assignee": t ? (t.assignee_name ?? "nobody") : undefined,
    "ticket.reporter": t?.reporter_name,
    "ticket.due": t?.due_date ?? (t ? "no due date" : undefined),
    "ticket.points": t?.story_points != null ? String(t.story_points) : undefined,
    "project.key": v.project?.key,
    "project.name": v.project?.name,
    "project.url": v.project ? new URL(`/p/${v.project.key}`, v.baseUrl).toString() : undefined,
    "trigger.user": v.ctx.trigger?.userName ?? (v.ctx.trigger?.actorKind === "automation" ? "Workloop" : v.ctx.trigger ? "Someone" : undefined),
    "comment.text": v.ctx.comment?.text,
    "sprint.name": v.ctx.sprint?.name,
    "approval.note": v.ctx.approval?.note,
    "approval.by": v.ctx.approval?.by,
    "approval.decision": v.ctx.approval?.decision,
    "webhook.body": v.ctx.webhook ? JSON.stringify(v.ctx.webhook.body) : undefined,
    "schedule.count": v.ctx.schedule ? String(v.ctx.schedule.count) : undefined,
    "schedule.list": v.ctx.schedule?.list,
    "flow.name": v.ctx.flow?.name,
    now: today,
  };
  return text.replace(/\{\{\s*([a-z._]+)\s*(?:([+-])\s*(\d{1,4})d)?\s*\}\}/gi, (whole, name: string, sign?: string, n?: string) => {
    const key = name.toLowerCase();
    if (key === "now" && sign && n) return esc(addDays(today, (sign === "-" ? -1 : 1) * Number(n)), format);
    if (key.startsWith("webhook.body.") && v.ctx.webhook) {
      const val = key.slice(13).split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), v.ctx.webhook.body);
      return val === undefined ? "" : esc(typeof val === "string" ? val : JSON.stringify(val), format);
    }
    if (!(key in values)) return whole;
    const val = values[key];
    return val === undefined || val === null ? "" : esc(val, format);
  });
}

function esc(s: string, format: Format): string {
  if (format === "json") return JSON.stringify(s).slice(1, -1);
  if (format === "markdown") return s.replace(/([\\`*_[\]<>|])/g, "\\$1");
  return s;
}

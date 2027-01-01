import "server-only";
import type { Db } from "@/lib/server/supabase";
import { badRequest, fromDbError } from "@/lib/api/errors";
import { applyWql, compileWql, type WqlContext } from "@/lib/server/wql";
import { TIME_GROUPS, weekOf, type GroupAnswer, type GroupRow, type WqlGroup, type WqlMeasure } from "@/lib/shared/wql/group";

/** The most tickets one grouping reads; past this the answer says truncated. */
export const GROUP_LIMIT = 5000;

type Row = {
  id: string;
  project_id: string;
  status_id: string;
  status_category: string;
  type_id: string;
  priority: string;
  priority_id: string | null;
  assignee_id: string | null;
  sprint_id: string | null;
  milestone_id: string | null;
  label_ids: string[] | null;
  story_points: number | null;
  estimate_hours: number | null;
  due_date: string | null;
  created_at: string;
  completed_at: string | null;
};
const COLS = "id,project_id,status_id,status_category,type_id,priority,priority_id,assignee_id,sprint_id,milestone_id,label_ids,story_points,estimate_hours,due_date,created_at,completed_at";

const CATEGORY: Record<string, string> = { todo: "To do", in_progress: "In progress", done: "Done" };
const PRIORITY: Record<string, string> = { urgent: "Urgent", high: "High", medium: "Medium", low: "Low", none: "No priority" };
const NONE = "__none";

type Named = { id: string; name: string; color?: string | null; category?: string | null };
async function names(db: Db, table: string, ids: string[], cols = "id,name,color"): Promise<Map<string, Named>> {
  if (!ids.length) return new Map();
  const out = new Map<string, Named>();
  for (let i = 0; i < ids.length; i += 200) {
    const r = await db.from(table as never).select(cols).in("id", ids.slice(i, i + 200));
    if (r.error) throw fromDbError(r.error);
    for (const x of (r.data ?? []) as unknown as Named[]) out.set(x.id, x);
  }
  return out;
}

type Label = { label: string; color?: string | null; tone?: "good" | null };
type Keyer = { keysOf: (x: Row) => string[]; labelOf: (k: string) => Label };

/** Which key(s) each ticket falls under for one grouping, and how each key is named. */
async function keyer(db: Db, rows: Row[], group: WqlGroup): Promise<Keyer> {
  let keysOf: (x: Row) => string[] = () => [NONE];
  let labelOf: (k: string) => Label = (k) => ({ label: k });
  const uniq = (f: (x: Row) => string | null) => [...new Set(rows.map(f).filter((v): v is string => !!v))];
  switch (group) {
    case "status": {
      const m = await names(db, "statuses", uniq((x) => x.status_id), "id,name,color,category");
      keysOf = (x) => [m.get(x.status_id)?.name ?? "Unknown"];
      const color = new Map([...m.values()].map((s) => [s.name, s.color]));
      const done = new Set([...m.values()].filter((s) => s.category === "done").map((s) => s.name));
      labelOf = (k) => ({ label: k, color: color.get(k), tone: done.has(k) ? "good" : null });
      break;
    }
    case "status_category":
      keysOf = (x) => [x.status_category];
      labelOf = (k) => ({ label: CATEGORY[k] ?? k, tone: k === "done" ? "good" : null });
      break;
    case "priority": {
      const m = await names(db, "project_priorities", uniq((x) => x.priority_id));
      keysOf = (x) => [(x.priority_id && m.get(x.priority_id)?.name) || PRIORITY[x.priority] || x.priority];
      const color = new Map([...m.values()].map((s) => [s.name, s.color]));
      labelOf = (k) => ({ label: k, color: color.get(k) });
      break;
    }
    case "type": {
      const m = await names(db, "work_item_types", uniq((x) => x.type_id));
      keysOf = (x) => [m.get(x.type_id)?.name ?? "Unknown"];
      const color = new Map([...m.values()].map((s) => [s.name, s.color]));
      labelOf = (k) => ({ label: k, color: color.get(k) });
      break;
    }
    case "project": {
      const m = await names(db, "projects", uniq((x) => x.project_id), "id,name,color");
      keysOf = (x) => [x.project_id];
      labelOf = (k) => ({ label: m.get(k)?.name ?? "Unknown", color: m.get(k)?.color });
      break;
    }
    case "assignee": {
      const ids = uniq((x) => x.assignee_id);
      const m = new Map<string, string>();
      if (ids.length) {
        const p = await db.from("profiles").select("user_id,display_name").in("user_id", ids);
        if (p.error) throw fromDbError(p.error);
        for (const x of p.data ?? []) m.set(x.user_id, x.display_name);
      }
      keysOf = (x) => [x.assignee_id ?? NONE];
      labelOf = (k) => ({ label: k === NONE ? "Unassigned" : (m.get(k) ?? "Someone") });
      break;
    }
    case "label": {
      const m = await names(db, "labels", [...new Set(rows.flatMap((x) => x.label_ids ?? []))]);
      keysOf = (x) => (x.label_ids?.length ? [...new Set(x.label_ids.map((id) => m.get(id)?.name ?? "Unknown"))] : [NONE]);
      const color = new Map([...m.values()].map((s) => [s.name, s.color]));
      labelOf = (k) => (k === NONE ? { label: "No label" } : { label: k, color: color.get(k) });
      break;
    }
    case "sprint": {
      const m = await names(db, "sprints", uniq((x) => x.sprint_id), "id,name");
      keysOf = (x) => [x.sprint_id ?? NONE];
      labelOf = (k) => ({ label: k === NONE ? "No sprint" : (m.get(k)?.name ?? "Unknown") });
      break;
    }
    case "milestone": {
      const m = await names(db, "milestones", uniq((x) => x.milestone_id), "id,name");
      keysOf = (x) => [x.milestone_id ?? NONE];
      labelOf = (k) => ({ label: k === NONE ? "No milestone" : (m.get(k)?.name ?? "Unknown") });
      break;
    }
    case "due_week":
      keysOf = (x) => [x.due_date ? weekOf(x.due_date) : NONE];
      labelOf = (k) => ({ label: k === NONE ? "No due date" : k });
      break;
    case "created_week":
      keysOf = (x) => [weekOf(x.created_at)];
      break;
    case "done_week":
      keysOf = (x) => [x.completed_at ? weekOf(x.completed_at) : NONE];
      labelOf = (k) => ({ label: k === NONE ? "Not done" : k });
      break;
  }

  return { keysOf, labelOf };
}

/**
 * Runs a WQL ticket query with the person's own access and groups the tickets by one field.
 * Statuses, types, priorities and labels group by name, so "Done" in two projects is one bar.
 */
export async function groupWql(db: Db, src: string, ctx: WqlContext, group: WqlGroup, measure: WqlMeasure, split?: WqlGroup): Promise<GroupAnswer> {
  const compiled = await compileWql(db, src, ctx);
  if (compiled.kind !== "ticket") throw badRequest("Grouping works on tickets. Remove kind = doc or kind = form.");
  const r = await applyWql(db.from("work_item_list").select(COLS, { count: "exact" }).is("deleted_at", null), compiled, false).order("id").range(0, GROUP_LIMIT - 1);
  if (r.error) throw fromDbError(r.error);
  const rows = (r.data ?? []) as unknown as Row[];
  const matched = r.count ?? rows.length;
  const amount = (x: Row) => (measure === "points" ? (x.story_points ?? 0) : measure === "hours" ? Number(x.estimate_hours ?? 0) : 1);

  const main = await keyer(db, rows, group);
  const sub = split && split !== group ? await keyer(db, rows, split) : null;
  const acc = new Map<string, { value: number; tickets: number; parts: Map<string, number> }>();
  const seriesTotal = new Map<string, number>();
  let total = 0;
  for (const x of rows) {
    const a = amount(x);
    total += a;
    const subKeys = sub ? sub.keysOf(x) : [];
    for (const k of main.keysOf(x)) {
      const cur = acc.get(k) ?? { value: 0, tickets: 0, parts: new Map<string, number>() };
      cur.value += a;
      cur.tickets += 1;
      for (const sk of subKeys) {
        cur.parts.set(sk, (cur.parts.get(sk) ?? 0) + a);
        seriesTotal.set(sk, (seriesTotal.get(sk) ?? 0) + a);
      }
      acc.set(k, cur);
    }
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  let out: GroupRow[] = [...acc.entries()].map(([key, v]) => ({
    key,
    ...main.labelOf(key),
    value: round(v.value),
    tickets: v.tickets,
    ...(sub ? { parts: [...v.parts.entries()].map(([pk, pv]) => ({ key: pk, ...sub.labelOf(pk), value: round(pv) })) } : {}),
  }));
  if (TIME_GROUPS.includes(group)) out = out.filter((x) => x.key !== NONE).sort((a, b) => a.key.localeCompare(b.key));
  else out.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  const series = sub
    ? [...seriesTotal.entries()]
        .sort((a, b) => (TIME_GROUPS.includes(split!) ? a[0].localeCompare(b[0]) : b[1] - a[1]))
        .slice(0, 12)
        .map(([k, v]) => ({ key: k, ...sub.labelOf(k), value: round(v) }))
    : undefined;
  return { group, measure, rows: out.slice(0, 100), total: round(total), matched, truncated: matched > rows.length, ...(sub ? { split, series } : {}) };
}

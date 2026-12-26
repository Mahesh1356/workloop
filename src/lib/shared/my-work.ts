import { z } from "zod";

/**
 * My work's ticket lists: which tickets, filters, grouping and order. Each list widget keeps
 * its own, so someone can have "Assigned to me" next to "Watching". Pure functions, shared by
 * the page and the tests.
 */

export const MY_WORK_SCOPES = [
  { value: "assigned", label: "Assigned to me" },
  { value: "reported", label: "Reported by me" },
  { value: "watching", label: "Watching" },
] as const;
export type MyWorkScope = (typeof MY_WORK_SCOPES)[number]["value"];

export const DUE_BUCKETS = [
  { value: "overdue", label: "Overdue" },
  { value: "today", label: "Due today" },
  { value: "week", label: "This week" },
  { value: "later", label: "Later" },
  { value: "none", label: "No due date" },
] as const;
export type DueBucket = (typeof DUE_BUCKETS)[number]["value"];

export const MY_WORK_GROUPS = [
  { value: "due", label: "Due date" },
  { value: "project", label: "Project" },
  { value: "status", label: "Status" },
  { value: "priority", label: "Priority" },
  { value: "none", label: "No grouping" },
] as const;
export type MyWorkGroup = (typeof MY_WORK_GROUPS)[number]["value"];

export const MY_WORK_SORTS = [
  { value: "due", label: "Due date" },
  { value: "priority", label: "Priority" },
  { value: "updated", label: "Last updated" },
  { value: "created", label: "Newest" },
] as const;
export type MyWorkSort = (typeof MY_WORK_SORTS)[number]["value"];

export const PRIORITIES = ["urgent", "high", "medium", "low", "none"] as const;
export const CATEGORIES = ["todo", "in_progress", "done"] as const;

export const myWorkViewSchema = z.object({
  scope: z.enum(MY_WORK_SCOPES.map((s) => s.value) as [MyWorkScope, ...MyWorkScope[]]).default("assigned"),
  /** Also show tickets finished in the last N days (0: open only). */
  done_days: z.union([z.literal(0), z.literal(7), z.literal(30)]).default(0),
  group: z.enum(MY_WORK_GROUPS.map((s) => s.value) as [MyWorkGroup, ...MyWorkGroup[]]).default("due"),
  sort: z.enum(MY_WORK_SORTS.map((s) => s.value) as [MyWorkSort, ...MyWorkSort[]]).default("due"),
  projects: z.array(z.string().uuid()).max(50).default([]),
  priorities: z.array(z.enum(PRIORITIES)).max(5).default([]),
  categories: z.array(z.enum(CATEGORIES)).max(3).default([]),
  due: z.array(z.enum(DUE_BUCKETS.map((s) => s.value) as [DueBucket, ...DueBucket[]])).max(5).default([]),
  blocked: z.boolean().default(false),
});
export type MyWorkView = z.infer<typeof myWorkViewSchema>;
/**
 * The same fields with no defaults and all optional: for options saved in a layout,
 * so only what the person chose is stored (readView fills in the rest when reading).
 */
export const myWorkViewOptionsSchema = z.object(
  Object.fromEntries(Object.entries(myWorkViewSchema.shape).map(([k, v]) => [k, v.unwrap().optional()])) as {
    [K in keyof typeof myWorkViewSchema.shape]: z.ZodOptional<ReturnType<(typeof myWorkViewSchema.shape)[K]["unwrap"]>>;
  },
);
export const DEFAULT_VIEW: MyWorkView = myWorkViewSchema.parse({});

/** Read a saved view; anything unknown or broken falls back to the defaults. */
export function readView(raw: unknown): MyWorkView {
  const r = myWorkViewSchema.safeParse(raw ?? {});
  return r.success ? r.data : DEFAULT_VIEW;
}

/** How many filters are on (for the "Filters · 2" button). */
export function filterCount(v: MyWorkView): number {
  return [v.projects.length, v.priorities.length, v.categories.length, v.due.length, v.blocked ? 1 : 0].filter(Boolean).length;
}

export type MyWorkRow = {
  id: string; key: string; title: string; project_id: string; project_key: string; project_name?: string;
  priority: (typeof PRIORITIES)[number]; status_category: (typeof CATEGORIES)[number];
  due_date: string | null; is_blocked: boolean; updated_at: string; created_at: string;
};

export function dueBucket(due: string | null, today: string, weekEnd: string): DueBucket {
  if (!due) return "none";
  if (due < today) return "overdue";
  if (due === today) return "today";
  if (due <= weekEnd) return "week";
  return "later";
}

const PRIO_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3, none: 4 };
const CAT_RANK: Record<string, number> = { in_progress: 0, todo: 1, done: 2 };

/** Filter, search and sort rows for a view. `today`/`weekEnd` are YYYY-MM-DD. */
export function applyView<T extends MyWorkRow>(rows: readonly T[], v: MyWorkView, q: string, today: string, weekEnd: string): T[] {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const out = rows.filter((r) =>
    (!v.projects.length || v.projects.includes(r.project_id)) &&
    (!v.priorities.length || v.priorities.includes(r.priority)) &&
    (!v.categories.length || v.categories.includes(r.status_category)) &&
    (!v.due.length || v.due.includes(dueBucket(r.due_date, today, weekEnd))) &&
    (!v.blocked || r.is_blocked) &&
    words.every((w) => `${r.key} ${r.title} ${r.project_name ?? ""}`.toLowerCase().includes(w)),
  );
  const byDue = (a: T, b: T) => (a.due_date ?? "9999") < (b.due_date ?? "9999") ? -1 : (a.due_date ?? "9999") > (b.due_date ?? "9999") ? 1 : 0;
  const cmp: Record<MyWorkSort, (a: T, b: T) => number> = {
    due: (a, b) => byDue(a, b) || PRIO_RANK[a.priority]! - PRIO_RANK[b.priority]!,
    priority: (a, b) => PRIO_RANK[a.priority]! - PRIO_RANK[b.priority]! || byDue(a, b),
    updated: (a, b) => b.updated_at.localeCompare(a.updated_at),
    created: (a, b) => b.created_at.localeCompare(a.created_at),
  };
  return out.sort(cmp[v.sort]);
}

export type Group<T> = { key: string; label: string; rows: T[] };

/** Split sorted rows into groups, in a sensible order for each kind of group. */
export function groupRows<T extends MyWorkRow>(rows: readonly T[], g: MyWorkGroup, today: string, weekEnd: string): Group<T>[] {
  if (g === "none") return [{ key: "all", label: "All", rows: [...rows] }];
  const m = new Map<string, Group<T>>();
  const add = (key: string, label: string, r: T) => {
    if (!m.has(key)) m.set(key, { key, label, rows: [] });
    m.get(key)!.rows.push(r);
  };
  for (const r of rows) {
    if (g === "due") {
      const b = r.status_category === "done" ? null : dueBucket(r.due_date, today, weekEnd);
      add(b ?? "done", b ? DUE_BUCKETS.find((x) => x.value === b)!.label : "Done", r);
    } else if (g === "project") add(r.project_id, r.project_name ?? r.project_key, r);
    else if (g === "status") add(r.status_category, r.status_category === "in_progress" ? "In progress" : r.status_category === "todo" ? "To do" : "Done", r);
    else add(r.priority, r.priority === "none" ? "No priority" : r.priority[0]!.toUpperCase() + r.priority.slice(1), r);
  }
  const order =
    g === "due" ? [...DUE_BUCKETS.map((b) => b.value as string), "done"]
    : g === "status" ? Object.keys(CAT_RANK).sort((a, b) => CAT_RANK[a]! - CAT_RANK[b]!)
    : g === "priority" ? [...PRIORITIES]
    : null;
  const groups = [...m.values()];
  return order ? groups.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key)) : groups.sort((a, b) => a.label.localeCompare(b.label));
}

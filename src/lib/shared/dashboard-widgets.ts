import { z } from "zod";
import { conditionSchema, rangeSchema } from "./analytics-filter";
import { myWorkViewOptionsSchema } from "./my-work";
import { TABLE_COLUMN_VALUES, WQL_CHART_VALUES, WQL_GROUP_VALUES, WQL_MEASURE_VALUES } from "./wql/group";

/**
 * WL-19: the widgets a dashboard can hold. Each person arranges their own: which widgets,
 * their order, their size and an optional filter of their own (added to the dashboard's).
 * The server checks kinds, sizes and permissions again when a dashboard is saved.
 */

/** Columns a widget takes on a wide screen (the grid has 4). Phones always show one column. */
export const WIDGET_SIZES = [
  { value: "s", label: "Small", cols: 1 },
  { value: "m", label: "Medium", cols: 2 },
  { value: "l", label: "Large", cols: 3 },
  { value: "xl", label: "Full width", cols: 4 },
] as const;
export type WidgetSize = (typeof WIDGET_SIZES)[number]["value"];

export const PEOPLE_PERMISSIONS = ["analytics.people_all", "analytics.people_teams", "analytics.people_projects"] as const;

export type WidgetDef = {
  kind: string;
  label: string;
  description: string;
  sizes: readonly WidgetSize[];
  defaultSize: WidgetSize;
  /** The viewer needs at least one of these to add or see the widget. */
  anyOf?: readonly string[];
  /** Why the permission is needed, shown when it's missing. */
  needs?: string;
  /** "project": a project overview card; "me": a My work card. Neither goes on a dashboard. */
  place?: "project" | "me";
};

export const WIDGETS = [
  { kind: "kpis", label: "Headline numbers", description: "Open, in progress, overdue and done in the period, with the change from the period before.", sizes: ["l", "xl"], defaultSize: "xl" },
  { kind: "health", label: "Project health", description: "Milestone projections, or overdue share where there's no target date.", sizes: ["m", "l", "xl"], defaultSize: "xl" },
  { kind: "throughput", label: "Throughput", description: "Tickets finished and created per week.", sizes: ["m", "l", "xl"], defaultSize: "m" },
  { kind: "overdue", label: "Overdue", description: "Open tickets past their due date.", sizes: ["s", "m", "l", "xl"], defaultSize: "m" },
  {
    kind: "workload", label: "Workload", description: "Open work and points per person, to balance work.",
    sizes: ["m", "l", "xl"], defaultSize: "xl", anyOf: PEOPLE_PERMISSIONS,
    needs: "Your role needs one of the people analytics permissions to see other people's workload.",
  },
  { kind: "cycle_time", label: "Cycle time", description: "How long finished tickets took from first being started to done: 50th, 85th and 95th percentile, and the spread.", sizes: ["m", "l", "xl"], defaultSize: "m" },
  { kind: "ageing", label: "Ageing work", description: "Tickets in progress, oldest first, against how long finished work usually takes.", sizes: ["m", "l", "xl"], defaultSize: "m" },
  { kind: "cfd", label: "Cumulative flow", description: "Tickets to do, in progress and done at the end of each day. A widening middle band means work is piling up.", sizes: ["m", "l", "xl"], defaultSize: "l" },
  { kind: "sprints", label: "Sprint report", description: "Per sprint: committed at the start, added, removed, done and carried over. Filter by sprint to pick sprints.", sizes: ["m", "l", "xl"], defaultSize: "xl" },
  { kind: "breakdown", label: "Breakdown", description: "Open and done tickets grouped by any field: status, priority, type, project, assignee, label, sprint, milestone or a custom field.", sizes: ["s", "m", "l", "xl"], defaultSize: "m" },
  { kind: "wql", label: "WQL query", description: "Tickets that match a WQL query (like Jira's JQL), across every project you can see. Write the query once; the list stays up to date.", sizes: ["m", "l", "xl"], defaultSize: "l" },
  { kind: "wql_chart", label: "Graph", description: "A chart of the tickets a WQL query finds, grouped by any field: bars, columns, stacked columns, line, area, donut, pie, a table or one number.", sizes: ["s", "m", "l", "xl"], defaultSize: "m" },
  { kind: "wql_compare", label: "Compare", description: "Two WQL queries side by side, such as this week against last week or bugs against other work, with the change between them. Add a grouping to compare person by person.", sizes: ["s", "m", "l", "xl"], defaultSize: "m" },
  { kind: "wql_table", label: "Table", description: "The tickets a WQL query finds as a table, with the columns you pick. Click a column to sort.", sizes: ["m", "l", "xl"], defaultSize: "l" },
  // Project overview cards: each person arranges the overview, the same on every project.
  { kind: "ov_stats", label: "Ticket counts", description: "Total, open, in progress, done and overdue tickets in this project.", sizes: ["l", "xl"], defaultSize: "xl", place: "project" },
  { kind: "ov_sprint", label: "Active sprint", description: "The running sprint: goal, days left and progress. Scrum projects only.", sizes: ["m", "l", "xl"], defaultSize: "m", place: "project" },
  { kind: "ov_status", label: "Tickets by status", description: "Where work sits right now.", sizes: ["s", "m", "l", "xl"], defaultSize: "m", place: "project" },
  { kind: "ov_milestones", label: "Milestones", description: "Progress toward target dates.", sizes: ["m", "l", "xl"], defaultSize: "m", place: "project" },
  { kind: "ov_workload", label: "Project workload", description: "Open tickets per person in this project.", sizes: ["s", "m", "l", "xl"], defaultSize: "m", place: "project" },
  { kind: "ov_activity", label: "Activity", description: "Recent changes in this project.", sizes: ["s", "m", "l", "xl"], defaultSize: "m", place: "project" },
  // My work cards: each person arranges their own My work page.
  { kind: "mw_counts", label: "Due counts", description: "Your open tickets that are overdue, due today, this week and later.", sizes: ["l", "xl"], defaultSize: "xl", place: "me" },
  { kind: "mw_tickets", label: "Ticket list", description: "Your tickets with search, filters, grouping and sorting. Add more than one, for example Assigned to me and Watching.", sizes: ["m", "l", "xl"], defaultSize: "l", place: "me" },
  { kind: "mw_inbox", label: "Notifications", description: "Your latest notifications.", sizes: ["s", "m"], defaultSize: "s", place: "me" },
  { kind: "mw_upcoming", label: "Coming up", description: "Your tickets due in the next two weeks, day by day.", sizes: ["m", "l", "xl"], defaultSize: "m", place: "me" },
  { kind: "mw_sprints", label: "Your sprints", description: "Running sprints with your tickets in them, and how many you've finished.", sizes: ["s", "m", "l"], defaultSize: "s", place: "me" },
  { kind: "mw_week", label: "Your week", description: "What you finished in the last 7 days, with a link to your work over time.", sizes: ["s", "m"], defaultSize: "s", place: "me" },
] as const satisfies readonly WidgetDef[];

/** What a Breakdown widget can group by (custom fields are added as field:<id>). */
export const BREAKDOWN_GROUPS = [
  { value: "status", label: "Status" },
  { value: "status_category", label: "Status group" },
  { value: "priority", label: "Priority" },
  { value: "type", label: "Type" },
  { value: "project", label: "Project" },
  { value: "assignee", label: "Assignee" },
  { value: "label", label: "Label" },
  { value: "sprint", label: "Sprint" },
  { value: "milestone", label: "Milestone" },
] as const;

export type WidgetKind = (typeof WIDGETS)[number]["kind"];
const KINDS = WIDGETS.map((w) => w.kind) as [WidgetKind, ...WidgetKind[]];

export function widgetDef(kind: string): WidgetDef | undefined {
  return (WIDGETS as readonly WidgetDef[]).find((w) => w.kind === kind);
}

/** Whether someone holding these permissions may add or see a widget of this kind. */
export function canUseWidget(kind: string, perms: readonly string[]): boolean {
  const def = widgetDef(kind);
  if (!def) return false;
  return !def.anyOf || def.anyOf.some((p) => perms.includes(p));
}

export const MAX_WIDGETS = 24;
export const MAX_DASHBOARDS = 20;

export const widgetSchema = z
  .object({
    id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
    kind: z.enum(KINDS),
    size: z.enum(WIDGET_SIZES.map((s) => s.value) as [WidgetSize, ...WidgetSize[]]),
    title: z.string().trim().max(80).optional(),
    /** Breakdown: what to group by. */
    group: z.string().regex(/^(status|status_category|priority|type|project|assignee|label|sprint|milestone|field:[0-9a-f-]{36})$/).optional(),
    /** WQL query widget: the query (WL-31). */
    wql: z.string().trim().max(2000).optional(),
    /** WQL chart: how to group, what to count and how to draw it. */
    by: z.enum(WQL_GROUP_VALUES).optional(),
    measure: z.enum(WQL_MEASURE_VALUES).optional(),
    chart: z.enum(WQL_CHART_VALUES).optional(),
    /** Graph: a second grouping for stacked columns. */
    split: z.enum(WQL_GROUP_VALUES).optional(),
    /** Compare: the second query and the names of both sides. */
    wql2: z.string().trim().max(2000).optional(),
    label: z.string().trim().max(40).optional(),
    label2: z.string().trim().max(40).optional(),
    /** Table: the columns to show, in order. */
    columns: z.array(z.enum(TABLE_COLUMN_VALUES)).min(1).max(9).optional(),
    /** My work ticket list: which tickets, filters, grouping and order. */
    options: myWorkViewOptionsSchema.optional(),
    /** Added to the dashboard's filter: its own dates win, conditions are added. */
    filter: z.object({ range: rangeSchema.optional(), where: z.array(conditionSchema).max(30).optional() }).optional(),
    /** Where the card sits on the 12-column grid and how big it is (rows of 36px). Missing: placed by size. */
    layout: z
      .object({ x: z.number().int().min(0).max(11), y: z.number().int().min(0).max(500), w: z.number().int().min(2).max(12), h: z.number().int().min(3).max(30) })
      .refine((l) => l.x + l.w <= 12, { message: "The card doesn't fit in 12 columns" })
      .optional(),
  })
  .refine((w) => (widgetDef(w.kind)!.sizes as readonly string[]).includes(w.size), { message: "That size isn't available for this widget", path: ["size"] });
export type DashboardWidget = z.infer<typeof widgetSchema>;

export const widgetsSchema = z
  .array(widgetSchema)
  .max(MAX_WIDGETS, `A dashboard holds up to ${MAX_WIDGETS} widgets`)
  .refine((ws) => new Set(ws.map((w) => w.id)).size === ws.length, { message: "Each widget needs its own id" });

/* ------------------------------------------------------------------ grid layout */

/** The dashboard grid: 12 columns of rows this tall, with this gap between cards. */
export const GRID = { cols: 12, rowHeight: 36, gap: 16 } as const;
export type WidgetLayout = { x: number; y: number; w: number; h: number };
const SIZE_COLS: Record<WidgetSize, number> = { s: 3, m: 6, l: 9, xl: 12 };

/** A sensible height in rows for a card that hasn't been sized by hand. */
export function defaultRows(w: Pick<DashboardWidget, "kind" | "chart" | "by" | "size">): number {
  if (w.kind === "wql_chart" && w.chart === "number") return 4;
  if (w.kind === "kpis" || w.kind === "ov_stats") return 4;
  if (w.kind === "wql_compare") return w.chart === "bar" ? 8 : 5;
  if (w.kind === "wql_table" || w.kind === "wql" || w.kind === "sprints" || w.kind === "workload") return 9;
  if (w.kind === "wql_chart" && (w.chart === "donut" || w.chart === "pie")) return 7;
  return 8;
}

/** The widest size a card's width (in columns) can be, among the sizes its kind allows. */
export function sizeForCols(kind: string, cols: number): WidgetSize {
  const def = widgetDef(kind);
  const allowed = (def?.sizes ?? ["m"]) as readonly WidgetSize[];
  let best = allowed[0];
  for (const s of allowed) if (Math.abs(SIZE_COLS[s] - cols) < Math.abs(SIZE_COLS[best] - cols)) best = s;
  return best;
}

/**
 * Every card's place on the grid: kept where it was placed by hand, and cards without a
 * place go in the first gap that fits, left to right and top to bottom, at their size's width.
 */
export function packLayout(widgets: readonly DashboardWidget[]): Map<string, WidgetLayout> {
  const out = new Map<string, WidgetLayout>();
  const taken: WidgetLayout[] = [];
  const hits = (a: WidgetLayout) => taken.some((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h);
  for (const w of widgets) if (w.layout) { out.set(w.id, w.layout); taken.push(w.layout); }
  for (const w of widgets) {
    if (w.layout) continue;
    const cols = Math.min(GRID.cols, SIZE_COLS[w.size] ?? 6);
    const h = defaultRows(w);
    let placed: WidgetLayout | null = null;
    for (let y = 0; !placed && y < 1000; y++) {
      for (let x = 0; x + cols <= GRID.cols; x++) {
        const c = { x, y, w: cols, h };
        if (!hits(c)) { placed = c; break; }
      }
    }
    placed ??= { x: 0, y: 0, w: cols, h };
    out.set(w.id, placed);
    taken.push(placed);
  }
  return out;
}

/** The same widgets with every place written down (for saving after a drag, or when AI adds one). */
export function withLayout(widgets: readonly DashboardWidget[]): DashboardWidget[] {
  const pos = packLayout(widgets);
  return widgets.map((w) => ({ ...w, layout: pos.get(w.id)! }));
}

/** A short random id for a new widget. */
export function newWidgetId(): string {
  return Math.random().toString(36).slice(2, 10);
}

/** Kinds a new dashboard starts with; the rest are added from Add widget. */
export const DEFAULT_KINDS = ["kpis", "health", "throughput", "overdue", "workload"] as const;

/** The widgets a new dashboard starts with: the usual ones the person may see. */
export function defaultWidgets(perms: readonly string[]): DashboardWidget[] {
  return (WIDGETS as readonly WidgetDef[])
    .filter((w) => (DEFAULT_KINDS as readonly string[]).includes(w.kind) && canUseWidget(w.kind, perms))
    .map((w) => ({ id: w.kind, kind: w.kind as WidgetKind, size: w.defaultSize }));
}

/** Kinds a dashboard can hold (not the project overview cards). */
export const DASHBOARD_KINDS: readonly string[] = (WIDGETS as readonly WidgetDef[]).filter((w) => !w.place).map((w) => w.kind);

/** Kinds My work can hold: its own cards, plus charts that show only your tickets. */
export const MY_WORK_KINDS: readonly string[] = [
  ...(WIDGETS as readonly WidgetDef[]).filter((w) => w.place === "me").map((w) => w.kind),
  "throughput", "cycle_time", "ageing", "cfd", "breakdown", "wql", "wql_chart", "wql_compare", "wql_table",
];

/** A card drawn by its page (overview or My work), not a dashboard widget. */
export function isPageCard(kind: string): boolean {
  return !!widgetDef(kind)?.place;
}

/**
 * Kinds a project overview can hold: its own cards, plus dashboard widgets that make sense
 * for one project (they show only that project's tickets).
 */
export const OVERVIEW_KINDS: readonly string[] = [
  ...(WIDGETS as readonly WidgetDef[]).filter((w) => w.place === "project").map((w) => w.kind),
  "kpis", "throughput", "overdue", "cycle_time", "ageing", "cfd", "sprints", "breakdown",
];

export function isOverviewCard(kind: string): boolean {
  return widgetDef(kind)?.place === "project";
}

/** The overview everyone starts with (what the page showed before it could be arranged). */
export function defaultOverview(method: "scrum" | "kanban"): DashboardWidget[] {
  const w = (kind: WidgetKind, size: WidgetSize): DashboardWidget => ({ id: kind, kind, size });
  return method === "scrum"
    ? [w("ov_stats", "xl"), w("ov_sprint", "m"), w("ov_status", "m"), w("ov_milestones", "m"), w("ov_workload", "m"), w("ov_activity", "xl")]
    : [w("ov_stats", "xl"), w("ov_status", "m"), w("ov_workload", "m"), w("ov_milestones", "m"), w("ov_activity", "m")];
}

/** My work as everyone starts with it. */
export function defaultMyWork(): DashboardWidget[] {
  const w = (kind: WidgetKind, size: WidgetSize): DashboardWidget => ({ id: kind, kind, size });
  return [w("mw_counts", "xl"), w("mw_tickets", "l"), w("mw_inbox", "s"), w("mw_upcoming", "m"), w("mw_sprints", "s"), w("mw_week", "s")];
}

export const myWorkSchema = widgetsSchema.refine((ws) => ws.every((w) => MY_WORK_KINDS.includes(w.kind)), { message: "That widget can't go on My work" });

/** A saved overview: only overview kinds. */
export const overviewSchema = widgetsSchema.refine((ws) => ws.every((w) => OVERVIEW_KINDS.includes(w.kind)), { message: "That widget can't go on a project overview" });

/** Kinds in this list the person may not use (to refuse a save). */
export function forbiddenKinds(widgets: readonly { kind: string }[], perms: readonly string[]): string[] {
  return [...new Set(widgets.filter((w) => !canUseWidget(w.kind, perms)).map((w) => w.kind))];
}

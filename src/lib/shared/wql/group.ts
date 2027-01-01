/**
 * WQL grouping (1.0.0): count the tickets a WQL query finds, grouped by one field.
 * Shared by the group API, chart widgets and the MCP tools.
 */
export const WQL_GROUPS = [
  { value: "status", label: "Status" },
  { value: "status_category", label: "Status group" },
  { value: "priority", label: "Priority" },
  { value: "type", label: "Type" },
  { value: "project", label: "Project" },
  { value: "assignee", label: "Assignee" },
  { value: "label", label: "Label" },
  { value: "sprint", label: "Sprint" },
  { value: "milestone", label: "Milestone" },
  { value: "due_week", label: "Due week" },
  { value: "created_week", label: "Created week" },
  { value: "done_week", label: "Done week" },
] as const;
export type WqlGroup = (typeof WQL_GROUPS)[number]["value"];
export const WQL_GROUP_VALUES = WQL_GROUPS.map((g) => g.value) as [WqlGroup, ...WqlGroup[]];

export const WQL_MEASURES = [
  { value: "count", label: "Tickets" },
  { value: "points", label: "Story points" },
  { value: "hours", label: "Estimated hours" },
] as const;
export type WqlMeasure = (typeof WQL_MEASURES)[number]["value"];
export const WQL_MEASURE_VALUES = WQL_MEASURES.map((m) => m.value) as [WqlMeasure, ...WqlMeasure[]];

export const WQL_CHARTS = [
  { value: "bar", label: "Bars (across)" },
  { value: "column", label: "Columns (up)" },
  { value: "stacked", label: "Stacked columns" },
  { value: "line", label: "Line" },
  { value: "area", label: "Area" },
  { value: "donut", label: "Donut" },
  { value: "pie", label: "Pie" },
  { value: "number", label: "Single number" },
  { value: "table", label: "Table" },
] as const;
export type WqlChart = (typeof WQL_CHARTS)[number]["value"];
export const WQL_CHART_VALUES = WQL_CHARTS.map((c) => c.value) as [WqlChart, ...WqlChart[]];

/** Groups that are weeks: shown in date order, not by size. */
export const TIME_GROUPS: readonly WqlGroup[] = ["due_week", "created_week", "done_week"];

/** tone "good" marks finished work (Done), drawn in green; everything else uses one colour family. */
export type GroupPart = { key: string; label: string; color?: string | null; tone?: "good" | null; value: number };
export type GroupRow = { key: string; label: string; color?: string | null; tone?: "good" | null; value: number; tickets: number; parts?: GroupPart[] };
export type GroupAnswer = {
  group: WqlGroup;
  measure: WqlMeasure;
  rows: GroupRow[];
  total: number;
  matched: number;
  truncated: boolean;
  /** With a split: the second grouping, and its keys in order (for stacked charts). */
  split?: WqlGroup;
  series?: GroupPart[];
};

/** Columns a Table widget can show. */
export const TABLE_COLUMNS = [
  { value: "key", label: "Key" },
  { value: "title", label: "Title" },
  { value: "status", label: "Status" },
  { value: "assignee", label: "Assignee" },
  { value: "priority", label: "Priority" },
  { value: "due", label: "Due" },
  { value: "points", label: "Points" },
  { value: "updated", label: "Updated" },
  { value: "created", label: "Created" },
] as const;
export type TableColumn = (typeof TABLE_COLUMNS)[number]["value"];
export const TABLE_COLUMN_VALUES = TABLE_COLUMNS.map((c) => c.value) as [TableColumn, ...TableColumn[]];
export const DEFAULT_TABLE_COLUMNS: TableColumn[] = ["key", "title", "status", "assignee", "due"];

/** The change from B to A, as a whole percent (null when B is 0). */
export function changePct(a: number, b: number): number | null {
  if (!b) return null;
  return Math.round(((a - b) / b) * 100);
}

/** Monday of the ISO week for a date string (YYYY-MM-DD…), as YYYY-MM-DD. */
export function weekOf(date: string): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day);
  return d.toISOString().slice(0, 10);
}

/** Ready-made chart widgets people can add in one step (the "widget templates"). */
export type ChartTemplate = {
  key: string; title: string; description: string; wql: string; group: WqlGroup; measure: WqlMeasure; chart: WqlChart;
  /** Compare and Table templates. */
  kind?: "wql_chart" | "wql_compare" | "wql_table"; split?: WqlGroup; wql2?: string; label?: string; label2?: string; columns?: TableColumn[];
};
export const CHART_TEMPLATES: ChartTemplate[] = [
  { key: "open_by_assignee", title: "Open work by person", description: "Open tickets per assignee.", wql: "statusCategory != Done", group: "assignee", measure: "count", chart: "bar" },
  { key: "my_open_by_status", title: "My tickets by status", description: "Your open tickets, by status.", wql: "assignee = me() AND statusCategory != Done", group: "status", measure: "count", chart: "donut" },
  { key: "bugs_by_priority", title: "Open bugs by priority", description: "Open bugs, by priority.", wql: "type = Bug AND statusCategory != Done", group: "priority", measure: "count", chart: "bar" },
  { key: "overdue_count", title: "Overdue tickets", description: "One number: open tickets past their due date.", wql: "due < now() AND statusCategory != Done", group: "status_category", measure: "count", chart: "number" },
  { key: "done_per_week", title: "Done per week", description: "Tickets finished each week in the last 12 weeks.", wql: "statusCategory = Done AND resolved >= -12w", group: "done_week", measure: "count", chart: "line" },
  { key: "points_by_sprint", title: "Points by sprint", description: "Story points in each sprint.", wql: "sprint is not EMPTY", group: "sprint", measure: "points", chart: "bar" },
  { key: "open_by_project", title: "Open work by project", description: "Open tickets per project, as a table.", wql: "statusCategory != Done", group: "project", measure: "count", chart: "table" },
  { key: "by_label", title: "Tickets by label", description: "Open tickets per label.", wql: "statusCategory != Done", group: "label", measure: "count", chart: "bar" },
  { key: "open_by_person_status", title: "Open work by person and status", description: "Stacked columns: each person's open tickets, split by status.", wql: "statusCategory != Done", group: "assignee", split: "status", measure: "count", chart: "stacked" },
  { key: "created_per_week", title: "Created per week", description: "New tickets each week in the last 12 weeks, as an area.", wql: "created >= -12w", group: "created_week", measure: "count", chart: "area" },
  { key: "type_pie", title: "Open work by type", description: "A pie of open tickets by type.", wql: "statusCategory != Done", group: "type", measure: "count", chart: "pie" },
  { kind: "wql_compare", key: "done_week_vs_last", title: "Done this week vs last week", description: "Compare: tickets finished in the last 7 days and the 7 days before.", wql: "resolved >= -7d", wql2: "resolved >= -14d AND resolved < -7d", label: "Last 7 days", label2: "7 days before", group: "status_category", measure: "count", chart: "number" },
  { kind: "wql_compare", key: "created_vs_done", title: "Created vs done this month", description: "Compare: tickets created and finished in the last 30 days.", wql: "resolved >= -30d", wql2: "created >= -30d", label: "Done", label2: "Created", group: "status_category", measure: "count", chart: "number" },
  { kind: "wql_compare", key: "bugs_vs_tasks", title: "Bugs vs other work by person", description: "Compare: open bugs and other open tickets, person by person.", wql: "type = Bug AND statusCategory != Done", wql2: "type != Bug AND statusCategory != Done", label: "Bugs", label2: "Other work", group: "assignee", measure: "count", chart: "bar" },
  { kind: "wql_table", key: "due_this_week_table", title: "Due this week", description: "Table: open tickets due in the next 7 days, with status, person and due date.", wql: "due <= now() + 7d AND statusCategory != Done ORDER BY due ASC", group: "status", measure: "count", chart: "table", columns: ["key", "title", "status", "assignee", "due"] },
  { kind: "wql_table", key: "recently_done_table", title: "Recently done", description: "Table: tickets finished in the last 14 days.", wql: "resolved >= -14d ORDER BY resolved DESC", group: "status", measure: "count", chart: "table", columns: ["key", "title", "assignee", "points", "updated"] },
];

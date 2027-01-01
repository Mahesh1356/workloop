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
  { value: "bar", label: "Bar chart" },
  { value: "donut", label: "Donut" },
  { value: "number", label: "Single number" },
  { value: "table", label: "Table" },
  { value: "line", label: "Line over time" },
] as const;
export type WqlChart = (typeof WQL_CHARTS)[number]["value"];
export const WQL_CHART_VALUES = WQL_CHARTS.map((c) => c.value) as [WqlChart, ...WqlChart[]];

/** Groups that are weeks: shown in date order, not by size. */
export const TIME_GROUPS: readonly WqlGroup[] = ["due_week", "created_week", "done_week"];

export type GroupRow = { key: string; label: string; color?: string | null; value: number; tickets: number };
export type GroupAnswer = { group: WqlGroup; measure: WqlMeasure; rows: GroupRow[]; total: number; matched: number; truncated: boolean };

/** Monday of the ISO week for a date string (YYYY-MM-DD…), as YYYY-MM-DD. */
export function weekOf(date: string): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day);
  return d.toISOString().slice(0, 10);
}

/** Ready-made chart widgets people can add in one step (the "widget templates"). */
export const CHART_TEMPLATES: { key: string; title: string; description: string; wql: string; group: WqlGroup; measure: WqlMeasure; chart: WqlChart }[] = [
  { key: "open_by_assignee", title: "Open work by person", description: "Open tickets per assignee.", wql: "statusCategory != Done", group: "assignee", measure: "count", chart: "bar" },
  { key: "my_open_by_status", title: "My tickets by status", description: "Your open tickets, by status.", wql: "assignee = me() AND statusCategory != Done", group: "status", measure: "count", chart: "donut" },
  { key: "bugs_by_priority", title: "Open bugs by priority", description: "Open bugs, by priority.", wql: "type = Bug AND statusCategory != Done", group: "priority", measure: "count", chart: "bar" },
  { key: "overdue_count", title: "Overdue tickets", description: "One number: open tickets past their due date.", wql: "due < now() AND statusCategory != Done", group: "status_category", measure: "count", chart: "number" },
  { key: "done_per_week", title: "Done per week", description: "Tickets finished each week in the last 12 weeks.", wql: "statusCategory = Done AND resolved >= -12w", group: "done_week", measure: "count", chart: "line" },
  { key: "points_by_sprint", title: "Points by sprint", description: "Story points in each sprint.", wql: "sprint is not EMPTY", group: "sprint", measure: "points", chart: "bar" },
  { key: "open_by_project", title: "Open work by project", description: "Open tickets per project, as a table.", wql: "statusCategory != Done", group: "project", measure: "count", chart: "table" },
  { key: "by_label", title: "Tickets by label", description: "Open tickets per label.", wql: "statusCategory != Done", group: "label", measure: "count", chart: "bar" },
];

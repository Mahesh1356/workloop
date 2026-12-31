/**
 * WL-33: tickets as CSV, from a project's List view or a My work list. The caller
 * passes the rows and how to name things (statuses, people, labels…); the file is
 * written by toCsv() from analytics-csv, so it opens the same way everywhere.
 */
import type { CsvTable } from "./analytics-csv";

/** The ticket fields an export reads (a subset of the list row). */
export type CsvTicket = {
  key: string;
  title: string;
  project_key: string;
  project_name?: string;
  type_id: string;
  status_id: string;
  status_category: "todo" | "in_progress" | "done";
  priority: string;
  priority_id?: string | null;
  assignee_id: string | null;
  reporter_id?: string | null;
  label_ids: string[];
  component_ids?: string[];
  story_points: number | null;
  sprint_id: string | null;
  milestone_id: string | null;
  start_date?: string | null;
  due_date: string | null;
  is_blocked: boolean;
  children: number;
  children_done: number;
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
};

/** Columns a List view can show, in its order. "ticket" (key and title) always comes first. */
export const TICKET_CSV_COLUMNS = ["status", "priority", "assignee", "reporter", "labels", "components", "points", "sprint", "milestone", "due", "subtasks", "created", "updated"] as const;
export type TicketCsvColumn = (typeof TICKET_CSV_COLUMNS)[number];

export type TicketNames = {
  type?: (id: string) => string | undefined;
  status?: (id: string) => string | undefined;
  priority?: (id: string | null | undefined, level: string) => string | undefined;
  person?: (id: string | null) => string | undefined;
  label?: (id: string) => string | undefined;
  component?: (id: string) => string | undefined;
  sprint?: (id: string | null) => string | undefined;
  milestone?: (id: string | null) => string | undefined;
};

const CATEGORY: Record<string, string> = { todo: "To do", in_progress: "In progress", done: "Done" };
const LEVEL: Record<string, string> = { none: "No priority", low: "Low", medium: "Medium", high: "High", urgent: "Urgent" };
const day = (v: string | null | undefined) => (v ? v.slice(0, 10) : null);

const HEAD: Record<TicketCsvColumn, string> = {
  status: "Status",
  priority: "Priority",
  assignee: "Assignee",
  reporter: "Reporter",
  labels: "Labels",
  components: "Components",
  points: "Estimate",
  sprint: "Sprint",
  milestone: "Milestone",
  due: "Due date",
  subtasks: "Sub-tasks done",
  created: "Created",
  updated: "Updated",
};

function value(t: CsvTicket, c: TicketCsvColumn, n: TicketNames): string | number | null {
  switch (c) {
    case "status": return n.status?.(t.status_id) ?? CATEGORY[t.status_category] ?? null;
    case "priority": return n.priority?.(t.priority_id, t.priority) ?? LEVEL[t.priority] ?? t.priority;
    case "assignee": return t.assignee_id ? (n.person?.(t.assignee_id) ?? "Unknown") : null;
    case "reporter": return t.reporter_id ? (n.person?.(t.reporter_id) ?? "Unknown") : null;
    case "labels": return t.label_ids.map((id) => n.label?.(id)).filter(Boolean).join("; ") || null;
    case "components": return (t.component_ids ?? []).map((id) => n.component?.(id)).filter(Boolean).join("; ") || null;
    case "points": return t.story_points;
    case "sprint": return n.sprint?.(t.sprint_id) ?? null;
    case "milestone": return n.milestone?.(t.milestone_id) ?? null;
    case "due": return day(t.due_date);
    case "subtasks": return t.children ? `${t.children_done}/${t.children}` : null;
    case "created": return day(t.created_at);
    case "updated": return day(t.updated_at);
  }
}

/** A project's List view: Key, Type, Title, then the columns shown on screen, in the same order. */
export function listTable(rows: CsvTicket[], columns: readonly TicketCsvColumn[], names: TicketNames): CsvTable {
  const cols = TICKET_CSV_COLUMNS.filter((c) => columns.includes(c));
  return {
    head: ["Key", "Type", "Title", ...cols.map((c) => HEAD[c]), "Blocked"],
    rows: rows.map((t) => [t.key, names.type?.(t.type_id) ?? null, t.title, ...cols.map((c) => value(t, c, names)), t.is_blocked ? "Yes" : null]),
  };
}

/** The fields a My work list row carries (fewer than a project list row). */
export type MyWorkCsvRow = Pick<CsvTicket, "key" | "title" | "project_key" | "project_name" | "status_category" | "priority" | "priority_id" | "due_date" | "is_blocked" | "created_at" | "updated_at" | "completed_at">;

/** A My work list: tickets from many projects, so the project comes first. */
export function myWorkTable(rows: MyWorkCsvRow[], names: TicketNames): CsvTable {
  return {
    head: ["Key", "Project", "Title", "Status", "Priority", "Due date", "Blocked", "Created", "Updated", "Done on"],
    rows: rows.map((t) => [
      t.key, t.project_name ?? t.project_key, t.title, CATEGORY[t.status_category] ?? null,
      names.priority?.(t.priority_id, t.priority) ?? LEVEL[t.priority] ?? t.priority, day(t.due_date),
      t.is_blocked ? "Yes" : null, day(t.created_at), day(t.updated_at), day(t.completed_at),
    ]),
  };
}

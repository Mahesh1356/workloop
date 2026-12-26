/**
 * WL-23: dashboard widgets as CSV. Each widget kind becomes one table with plain
 * column names; toCsv() writes it so Excel, Numbers and Google Sheets open it
 * as-is (UTF-8 with a byte order mark, quoted cells, Windows line endings).
 */

type Cell = string | number | boolean | null | undefined;
export type CsvTable = { head: string[]; rows: Cell[][] };

type Obj = Record<string, unknown>;
const list = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : []);
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const n = (v: unknown): Cell => (typeof v === "number" ? v : v == null ? null : String(v));
const s = (v: unknown): Cell => (v == null ? null : String(v));
const day = (v: unknown): Cell => (typeof v === "string" ? v.slice(0, 10) : null);

const HEALTH: Record<string, string> = { on_track: "On track", at_risk: "At risk", slipping: "Slipping" };
const BREAKDOWN_LABEL: Record<string, string> = {
  status: "Status",
  status_category: "Status category",
  priority: "Priority",
  type: "Type",
  project: "Project",
  assignee: "Assignee",
  label: "Label",
  sprint: "Sprint",
  milestone: "Milestone",
};

/** One widget's data as a table. Unknown kinds give an empty table. */
export function analyticsTable(kind: string, data: unknown, opts: { group?: string } = {}): CsvTable {
  const d = obj(data);
  switch (kind) {
    case "kpis": {
      const t = obj(d.totals);
      return {
        head: ["Measure", "Value"],
        rows: [
          ["Created", n(t.created)],
          ["Done", n(t.done)],
          ["Done in the previous period", n(t.done_prev)],
          ["Open now", n(t.open)],
          ["Overdue now", n(t.overdue)],
          ["Average cycle time (days)", n(t.avg_cycle_days)],
        ],
      };
    }
    case "throughput":
      return { head: ["Week starting", "Created", "Done"], rows: list(d.weeks).map((w) => [day(w.week), n(w.created), n(w.done)]) };
    case "overdue":
      return {
        head: ["Key", "Title", "Status", "Priority", "Assignee", "Due date", "Days overdue"],
        rows: list(d.items).map((i) => [s(i.key), s(i.title), s(i.status_name), s(i.priority), s(i.assignee_name), day(i.due_date), n(i.days_overdue)]),
      };
    case "workload":
      return {
        head: ["Person", "Open", "In progress", "In review", "Done", "Done in the previous period", "Overdue", "Open points", "Average days in progress", "Average days in review"],
        rows: list(d.people).map((p) => [
          s(p.display_name), n(p.open), n(p.in_progress), n(p.in_review), n(p.done), n(p.done_prev), n(p.overdue), n(p.open_points), n(p.avg_days_in_progress), n(p.avg_days_in_review),
        ]),
      };
    case "health":
      return {
        head: ["Project", "Health", "Reason", "Open", "Done", "Total", "Overdue", "Open points", "Tickets per week", "Projected finish", "Milestone", "Milestone target"],
        rows: list(data).map((h) => [
          s(obj(h.project).name), HEALTH[String(h.health)] ?? s(h.health), s(h.reason), n(h.open), n(h.done), n(h.total), n(h.overdue), n(h.open_points), n(h.pace), day(h.projected),
          s(obj(h.milestone).name), day(obj(h.milestone).target_date),
        ]),
      };
    case "cycle_time":
      return {
        head: ["Cycle time", "Tickets"],
        rows: [
          ...list(d.buckets).map((b) => [s(b.label), n(b.count)]),
          ["Half finish within (days)", n(d.p50)],
          ["85% finish within (days)", n(d.p85)],
          ["95% finish within (days)", n(d.p95)],
          ["Tickets finished", n(d.count)],
        ],
      };
    case "ageing":
      return {
        head: ["Key", "Title", "Status", "Assignee", "Days in progress"],
        rows: list(d.items).map((i) => [s(i.key), s(i.title), s(i.status), s(i.assignee_name), n(i.days)]),
      };
    case "cfd":
      return { head: ["Date", "To do", "In progress", "Done"], rows: list(d.points).map((p) => [day(p.date), n(p.todo), n(p.in_progress), n(p.done)]) };
    case "sprints":
      return {
        head: ["Sprint", "Project", "State", "Start", "End", "Committed", "Added", "Removed", "Done", "Carried over", "Committed points", "Done points"],
        rows: list(d.sprints).map((x) => [
          s(x.name), s(x.project_key), s(x.state), day(x.start), day(x.end), n(x.committed), n(x.added), n(x.removed), n(x.done), n(x.carried_over), n(x.committed_points), n(x.done_points),
        ]),
      };
    case "breakdown": {
      const g = String(d.group ?? opts.group ?? "");
      const label = BREAKDOWN_LABEL[g] ?? (g.startsWith("field:") ? "Field value" : "Group");
      return { head: [label, "Open", "In progress", "Done"], rows: list(d.rows).map((r) => [s(r.label), n(r.open), n(r.in_progress), n(r.done)]) };
    }
    default:
      return { head: [], rows: [] };
  }
}

/** A cell as CSV: quoted when needed, and text that a spreadsheet would run as a formula is made plain. */
function cell(v: Cell): string {
  if (v == null) return "";
  let t = typeof v === "number" ? (Number.isFinite(v) ? String(v) : "") : String(v);
  if (typeof v !== "number" && /^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

/** The table as a CSV file's text. */
export function toCsv(t: CsvTable): string {
  const lines = [t.head, ...t.rows].map((r) => r.map(cell).join(","));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

/** "Overdue tickets 2026-09-27 to 2026-12-26.csv", safe for every file system. */
export function exportFileName(title: string, from?: string | null, to?: string | null): string {
  const base = title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Workloop export";
  return `${base}${from && to ? ` ${from} to ${to}` : ""}.csv`;
}

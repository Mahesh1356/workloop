/**
 * WL-26: columns of a combined board (tickets from several projects).
 *
 * By default the columns are the three status types: To do, In progress, Done. The owner can
 * instead set their own columns, each grouping status names (matched without regard to case),
 * so "In review" in one project and "Review" in another can share a column.
 * A card shows its ticket's own status; dropping it in a column sets the first status of that
 * ticket's own project that fits the column.
 */

import { checkWql, type CheckedClause } from "./wql/check";
import type { Node } from "./wql/parse";

export type StatusCategory = "todo" | "in_progress" | "done";

export type CustomColumn = { name: string; statuses: string[] };

export type BoardColumn = {
  /** Stable id inside one board: the category, or "c0", "c1"… for custom columns. */
  id: string;
  name: string;
  /** Set for the default columns. */
  category?: StatusCategory;
  /** Set for custom columns: lower-cased status names. */
  statuses?: string[];
};

export type StatusLite = { id: string; name: string; category: StatusCategory; position: number; project_id: string };

export const MAX_COLUMNS = 12;
export const MAX_BOARD_ITEMS = 500;

export const DEFAULT_COLUMNS: BoardColumn[] = [
  { id: "todo", name: "To do", category: "todo" },
  { id: "in_progress", name: "In progress", category: "in_progress" },
  { id: "done", name: "Done", category: "done" },
];

const norm = (s: string) => s.trim().toLowerCase();

/** The board's columns: its own, or the three status types. */
export function boardColumns(custom: CustomColumn[] | null | undefined): BoardColumn[] {
  if (!custom?.length) return DEFAULT_COLUMNS;
  return custom.map((c, i) => ({ id: `c${i}`, name: c.name.trim() || `Column ${i + 1}`, statuses: [...new Set(c.statuses.map(norm).filter(Boolean))] }));
}

/** Which column a status falls in, or null when no column takes it (custom columns only). */
export function columnOf(status: Pick<StatusLite, "name" | "category">, columns: BoardColumn[]): string | null {
  for (const c of columns) {
    if (c.category ? c.category === status.category : c.statuses?.includes(norm(status.name))) return c.id;
  }
  return null;
}

/**
 * The status a card gets when dropped in a column: the first (by position) status of the
 * ticket's own project that fits the column. Null when that project has none.
 */
export function targetStatus<S extends StatusLite>(column: BoardColumn, projectId: string, statuses: S[]): S | null {
  const fits = statuses
    .filter((s) => s.project_id === projectId && columnOf(s, [column]) === column.id)
    .sort((a, b) => a.position - b.position);
  return fits[0] ?? null;
}

/** Status names no custom column takes, so the owner can see which tickets are hidden. */
export function unmappedStatuses(columns: BoardColumn[], statuses: Pick<StatusLite, "name" | "category">[]): string[] {
  if (columns.some((c) => c.category)) return [];
  const out = new Map<string, string>();
  for (const s of statuses) if (columnOf(s, columns) === null && !out.has(norm(s.name))) out.set(norm(s.name), s.name);
  return [...out.values()].sort((a, b) => a.localeCompare(b));
}

/** The WQL a board made from a list of projects starts with. */
export function projectsWql(keys: string[]): string {
  const list = [...new Set(keys.map((k) => k.trim().toUpperCase()).filter(Boolean))];
  return list.length ? `project IN (${list.join(", ")})` : "";
}

/**
 * The project keys a board's query names (`project = X`, `project IN (X, Y)`), for its tags in
 * the left menu. Clauses inside NOT are skipped. Empty when the query names none or can't be read.
 */
export function boardProjectKeys(wql: string): string[] {
  let where: Node | null;
  try {
    where = checkWql(wql).where;
  } catch {
    return [];
  }
  const out = new Set<string>();
  const walk = (n: Node | null) => {
    if (!n) return;
    if (n.type === "and" || n.type === "or") return n.items.forEach(walk);
    if (n.type === "not") return;
    const c = n as CheckedClause;
    if (c.def?.name === "project" && (c.op === "=" || c.op === "in")) {
      for (const v of c.values) if (v.kind === "text") out.add(v.value.trim().toUpperCase());
    }
  };
  walk(where);
  return [...out];
}

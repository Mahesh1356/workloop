"use client";

import { type ReactNode } from "react";
import { personColor } from "@/components/common/user-avatar";
import type { ItemFilters, ItemRow, SavedView } from "../types";

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

export type TimelineGroup = "epic" | "assignee" | "status" | "sprint" | "none";
export type TimelineZoom = "day" | "week" | "month";
export type TimelineCol = "key" | "assignee" | "status" | "priority" | "dates";

export const GROUPS: { id: TimelineGroup; label: string; scrumOnly?: boolean }[] = [
  { id: "epic", label: "Epic" },
  { id: "assignee", label: "Assignee" },
  { id: "status", label: "Status" },
  { id: "sprint", label: "Sprint", scrumOnly: true },
  { id: "none", label: "No grouping" },
];
export const COLS: { id: TimelineCol; label: string; width: number }[] = [
  { id: "key", label: "Key", width: 64 },
  { id: "assignee", label: "Assignee", width: 36 },
  { id: "status", label: "Status", width: 116 },
  { id: "priority", label: "Priority", width: 32 },
  { id: "dates", label: "Dates", width: 112 },
];
export const DEFAULT_COLS: TimelineCol[] = ["key", "assignee", "status"];
export const TITLE_W = 240;
export const PHONE_LEFT_W = 124;

export type Prefs = {
  filters: ItemFilters;
  groupBy: TimelineGroup;
  zoom: TimelineZoom;
  columns: TimelineCol[];
  deps: boolean;
  sprints: boolean;
  milestones: boolean;
  /** Groups the person opened or closed (against each grouping's default). */
  toggled: string[];
  /** What the bar colour shows. */
  colorBy: ColorBy;
  viewId?: string | null;
};
export const DEFAULTS: Prefs = { filters: {}, groupBy: "epic", zoom: "week", columns: DEFAULT_COLS, deps: true, sprints: true, milestones: true, toggled: [], colorBy: "status" };

export type ColorBy = "status" | "person" | "priority";
export const COLOR_BY: { id: ColorBy; label: string }[] = [
  { id: "status", label: "Status" },
  { id: "person", label: "Person" },
  { id: "priority", label: "Priority" },
];
export const STATUS_LEGEND = [
  { label: "To do", color: "var(--tone-blue)" },
  { label: "In progress", color: "var(--status-progress)" },
  { label: "Done", color: "var(--status-done)" },
  { label: "Late", color: "var(--tone-red)" },
];
export const PRIORITY_COLOR: Record<string, string> = {
  urgent: "var(--priority-urgent)", high: "var(--priority-high)", medium: "var(--priority-medium)", low: "var(--priority-low)", none: "var(--muted-foreground)",
};

/** Bar colour for a ticket under the chosen "Colour by". Late wins in status mode. */
export function barColor(item: ItemRow, by: ColorBy, late: boolean): string {
  if (by === "person") return item.assignee_id ? personColor(item.assignee_id) : "var(--muted-foreground)";
  if (by === "priority") return PRIORITY_COLOR[item.priority] ?? "var(--muted-foreground)";
  if (late) return "var(--tone-red)";
  return item.status_category === "done" ? "var(--status-done)" : item.status_category === "in_progress" ? "var(--status-progress)" : "var(--tone-blue)";
}
export const prefsKey = (k: string) => `workloop:timeline:${k}`;
export function loadPrefs(k: string): Prefs {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(prefsKey(k)) : null;
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return DEFAULTS;
}

export function prefsFromView(v: SavedView, current: Prefs): Prefs {
  const { groupBy, timeline, ...filters } = (v.filters ?? {}) as ItemFilters & { groupBy?: string; timeline?: Partial<Prefs> };
  const ok = new Set(COLS.map((c) => c.id));
  const cols = ((v.columns as string[]) ?? []).filter((c): c is TimelineCol => ok.has(c as TimelineCol));
  return {
    ...current,
    ...(timeline ?? {}),
    filters,
    groupBy: GROUPS.some((g) => g.id === groupBy) ? (groupBy as TimelineGroup) : current.groupBy,
    columns: v.view_type === "timeline" && cols.length ? cols : current.columns,
    toggled: [],
    viewId: v.id,
  };
}

/* ------------------------------------------------------------------ */
/* Dates (whole days, UTC)                                             */
/* ------------------------------------------------------------------ */

export const DAY_MS = 86_400_000;
export const toDay = (s: string) => Math.floor(Date.parse(`${s.slice(0, 10)}T00:00:00Z`) / DAY_MS);
export const fromDay = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
export const localToday = () => {
  const d = new Date();
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
};
export const dayDate = (n: number) => new Date(n * DAY_MS);
export const PX: Record<TimelineZoom, number> = { day: 40, week: 16, month: 5 };
export const PAD: Record<TimelineZoom, number> = { day: 10, week: 28, month: 75 };
export const MIN_SPAN: Record<TimelineZoom, number> = { day: 45, week: 120, month: 420 };
export const NEW_LEN: Record<TimelineZoom, number> = { day: 3, week: 7, month: 14 };
export const MONTH = new Intl.DateTimeFormat(undefined, { month: "short", timeZone: "UTC" });
export const MONTH_YEAR = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
export const SHORT = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
export const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "narrow", timeZone: "UTC" });
export const fmtRange = (s: number, e: number) => (s === e ? SHORT.format(dayDate(s)) : `${SHORT.format(dayDate(s))} – ${SHORT.format(dayDate(e))}`);

/** The days a ticket covers, or null when it has no dates. */
export function span(it: Pick<ItemRow, "start_date" | "due_date">): [number, number] | null {
  const s = it.start_date ? toDay(it.start_date) : null;
  const e = it.due_date ? toDay(it.due_date) : null;
  if (s === null && e === null) return null;
  const a = s ?? e!;
  const b = e ?? s!;
  return a <= b ? [a, b] : [b, a];
}

/* ------------------------------------------------------------------ */
/* Rows                                                                */
/* ------------------------------------------------------------------ */

export type Group = { id: string; label: string; icon?: ReactNode; items: ItemRow[]; epic?: ItemRow; muted?: boolean };
export type Row =
  | { kind: "group"; group: Group; collapsed: boolean; span: [number, number] | null }
  | { kind: "item"; item: ItemRow; span: [number, number] | null; depth: number };

export const NO_DATES = "__nodates";


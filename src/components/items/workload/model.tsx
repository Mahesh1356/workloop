"use client";

import type { ItemFilters } from "../types";

export type WorkloadUnit = "points" | "hours" | "tickets";
export type Prefs = { filters: ItemFilters; unit: WorkloadUnit | null; weekOffset: number; showDone: boolean };
export const prefsKey = (k: string) => `workloop:workload:${k}`;
export function loadPrefs(k: string): Prefs {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(prefsKey(k)) : null;
    if (raw) return { filters: {}, unit: null, weekOffset: 0, showDone: false, ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return { filters: {}, unit: null, weekOffset: 0, showDone: false };
}

/* Dates as whole UTC days */
export const DAY_MS = 86_400_000;
export const toDay = (s: string) => Math.floor(Date.parse(`${s.slice(0, 10)}T00:00:00Z`) / DAY_MS);
export const fromDay = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
export const weekday = (n: number) => new Date(n * DAY_MS).getUTCDay();
export const mondayOf = (n: number) => n - ((weekday(n) + 6) % 7);
export const localToday = () => {
  const d = new Date();
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
};
export const SHORT = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
export const fmt = (n: number) => SHORT.format(new Date(n * DAY_MS));
export const isWorkday = (n: number) => weekday(n) !== 0 && weekday(n) !== 6;
export function workdays(a: number, b: number) {
  let n = 0;
  for (let d = a; d <= b; d++) if (isWorkday(d)) n++;
  return n;
}

export type Column = { id: string; label: string; sub?: string; start: number | null; end: number | null; sprintId?: string | null; kind: "sprint" | "week" | "backlog" | "nodate"; active?: boolean };
export const UNASSIGNED = "__unassigned";

export const unitLabel: Record<WorkloadUnit, { short: string; one: string; many: string }> = {
  points: { short: "pts", one: "point", many: "points" },
  hours: { short: "h", one: "hour", many: "hours" },
  tickets: { short: "", one: "ticket", many: "tickets" },
};
export const fmtNum = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ""));


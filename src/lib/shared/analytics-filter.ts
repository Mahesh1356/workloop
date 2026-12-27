/**
 * Analytics filters (WL-18): one format for the dashboard, its widgets and, later, the
 * List view and exports. A filter is a date range plus conditions on any ticket field.
 *
 * Values are matched across projects, so fields that differ per project (types,
 * statuses, labels) are matched by name, case ignored. The database applies the
 * conditions (app.analytics_items) and checks people permissions there.
 */
import { z } from "zod";
import { addDays } from "./dates";

export const DATE_PRESETS = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "this_quarter", label: "This quarter" },
  { value: "last_quarter", label: "Last quarter" },
  { value: "this_year", label: "This year" },
  { value: "12m", label: "Last 12 months" },
  { value: "custom", label: "Custom dates" },
] as const;
export type DatePreset = (typeof DATE_PRESETS)[number]["value"];

/** Fields a condition can use. "field" is a project's custom field (field_id). */
export const FILTER_FIELDS = [
  { key: "project", label: "Project" },
  { key: "team", label: "Team" },
  { key: "assignee", label: "Assignee" },
  { key: "reporter", label: "Reporter" },
  { key: "type", label: "Type" },
  { key: "status", label: "Status" },
  { key: "status_category", label: "Status group" },
  { key: "priority", label: "Priority" },
  { key: "label", label: "Label" },
  { key: "sprint", label: "Sprint" },
  { key: "milestone", label: "Milestone" },
  { key: "field", label: "Custom field" },
] as const;
export type FilterField = (typeof FILTER_FIELDS)[number]["key"];

export const FILTER_OPS = [
  { value: "is", label: "is" },
  { value: "is_not", label: "is not" },
  { value: "empty", label: "is empty" },
  { value: "not_empty", label: "is not empty" },
] as const;
export type FilterOp = (typeof FILTER_OPS)[number]["value"];

/** Special values: "me" (the viewer) for people, "none" (empty), "active" (the active sprint). */
export const SPECIAL_VALUES = { me: "me", none: "none", active: "active" } as const;

const plainDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

export const conditionSchema = z.object({
  field: z.enum(FILTER_FIELDS.map((f) => f.key) as [FilterField, ...FilterField[]]),
  op: z.enum(FILTER_OPS.map((o) => o.value) as [FilterOp, ...FilterOp[]]).default("is"),
  values: z.array(z.string().trim().min(1).max(200)).max(100).default([]),
  field_id: z.uuid().optional(),
}).refine((c) => c.field !== "field" || !!c.field_id, { message: "Pick a custom field", path: ["field_id"] })
  .refine((c) => c.op === "empty" || c.op === "not_empty" || c.values.length > 0, { message: "Pick at least one value", path: ["values"] });
export type Condition = z.infer<typeof conditionSchema>;

export const rangeSchema = z.object({
  preset: z.enum(DATE_PRESETS.map((p) => p.value) as [DatePreset, ...DatePreset[]]).default("90d"),
  from: plainDate.optional(),
  to: plainDate.optional(),
}).refine((r) => r.preset !== "custom" || (!!r.from && !!r.to), { message: "Pick a start and an end date", path: ["from"] })
  .refine((r) => !r.from || !r.to || r.from <= r.to, { message: "The start date must be before the end date", path: ["from"] });
export type DateRangeFilter = z.infer<typeof rangeSchema>;

export const filterSchema = z.object({
  range: rangeSchema.default({ preset: "90d" }),
  where: z.array(conditionSchema).max(30).default([]),
});
export type AnalyticsFilter = z.infer<typeof filterSchema>;

export const EMPTY_FILTER: AnalyticsFilter = { range: { preset: "90d" }, where: [] };

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** The inclusive dates a range covers, for a given "today" (YYYY-MM-DD, UTC). */
export function resolveRange(range: DateRangeFilter, today: string): { from: string; to: string } {
  const [y, m] = today.split("-").map(Number) as [number, number];
  const q = Math.floor((m - 1) / 3);
  switch (range.preset) {
    case "7d": return { from: addDays(today, -6), to: today };
    case "30d": return { from: addDays(today, -29), to: today };
    case "90d": return { from: addDays(today, -89), to: today };
    case "12m": return { from: addDays(today, -364), to: today };
    case "this_month": return { from: ymd(y, m, 1), to: today };
    case "last_month": {
      const ly = m === 1 ? y - 1 : y;
      const lm = m === 1 ? 12 : m - 1;
      return { from: ymd(ly, lm, 1), to: ymd(ly, lm, lastDay(ly, lm)) };
    }
    case "this_quarter": return { from: ymd(y, q * 3 + 1, 1), to: today };
    case "last_quarter": {
      const lq = q === 0 ? 3 : q - 1;
      const ly = q === 0 ? y - 1 : y;
      return { from: ymd(ly, lq * 3 + 1, 1), to: ymd(ly, lq * 3 + 3, lastDay(ly, lq * 3 + 3)) };
    }
    case "this_year": return { from: ymd(y, 1, 1), to: today };
    case "custom": return { from: range.from ?? addDays(today, -89), to: range.to ?? today };
  }
}

/** Short text for a range, e.g. "Last 30 days" or "Mar 1 – Apr 15". */
export function rangeLabel(range: DateRangeFilter, format: (d: string) => string): string {
  if (range.preset !== "custom") return DATE_PRESETS.find((p) => p.value === range.preset)!.label;
  return range.from && range.to ? `${format(range.from)} – ${format(range.to)}` : "Custom dates";
}

/** Widget filter on top of the dashboard's: its range wins if it has one; conditions add up. */
export function mergeFilters(base: AnalyticsFilter, extra?: Partial<AnalyticsFilter> | null): AnalyticsFilter {
  if (!extra) return base;
  return { range: extra.range ?? base.range, where: [...base.where, ...(extra.where ?? [])] };
}

/** Compact, URL-safe text for a filter (base64url of its JSON), and back. */
export function encodeFilter(f: AnalyticsFilter): string {
  const json = JSON.stringify(f);
  const b64 = typeof btoa === "function" ? btoa(unescape(encodeURIComponent(json))) : Buffer.from(json, "utf8").toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function decodeFilter(s: string | null | undefined): AnalyticsFilter | null {
  if (!s) return null;
  try {
    const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
    const json = typeof atob === "function" ? decodeURIComponent(escape(atob(b64))) : Buffer.from(b64, "base64").toString("utf8");
    const parsed = filterSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

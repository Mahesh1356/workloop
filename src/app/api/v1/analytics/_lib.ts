import "server-only";
import { z } from "zod";
import { filterSchema, resolveRange, type AnalyticsFilter } from "@/lib/shared/analytics-filter";
import { todayUtc } from "@/lib/shared/dates";

/** Widget kinds the analytics query answers (WL-18; more arrive with WL-21 and WL-14). */
export const QUERY_KINDS = ["kpis", "throughput", "overdue", "workload", "health"] as const;
export type QueryKind = (typeof QUERY_KINDS)[number];

export const queryBody = z.object({
  kind: z.enum(QUERY_KINDS),
  filter: filterSchema.default({ range: { preset: "90d" }, where: [] }),
  limit: z.number().int().min(1).max(200).optional(),
});

/** The database arguments for a filter: dates resolved for today (UTC), conditions as JSON. */
export function filterArgs(filter: AnalyticsFilter) {
  const { from, to } = resolveRange(filter.range, todayUtc());
  return { p_where: filter.where as never, p_from: from, p_to: to };
}

/** Saved filters: columns returned and the body to create one. */
export const FILTER_COLS = "id,name,filter,version,created_at,updated_at";
export const savedFilterBody = z.object({ name: z.string().trim().min(1, "Enter a name").max(80), filter: filterSchema });

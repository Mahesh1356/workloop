import "server-only";
import { z } from "zod";
import type { Db } from "@/lib/server/supabase";
import type { Json } from "@/lib/db/types";
import { badRequest, forbidden } from "@/lib/api/errors";
import { filterSchema, type AnalyticsFilter } from "@/lib/shared/analytics-filter";
import { DASHBOARD_KINDS, PEOPLE_PERMISSIONS, defaultWidgets, forbiddenKinds, widgetDef, widgetsSchema } from "@/lib/shared/dashboard-widgets";

export const DASH_COLS = "id,owner_id,name,filter,widgets,is_default,version,created_at,updated_at";

export const dashName = z.string().trim().min(1, "Enter a name").max(80);

export const createBody = z.object({
  name: dashName,
  /** Start from a copy of one of my dashboards instead of the default widgets. */
  copy_from: z.uuid().optional(),
});

export const patchBody = z.object({
  version: z.number().int().min(1),
  name: dashName.optional(),
  filter: filterSchema.optional(),
  widgets: widgetsSchema.optional(),
});

export async function myPermissions(db: Db): Promise<string[]> {
  const { data, error } = await db.rpc("my_permissions");
  if (error) throw error;
  return (data ?? []) as string[];
}

/** Refuse widgets the caller's role can't see. */
export function checkWidgets(widgets: readonly { kind: string }[], perms: readonly string[]) {
  const cards = widgets.filter((w) => !DASHBOARD_KINDS.includes(w.kind));
  if (cards.length) throw badRequest("Project overview cards can't go on a dashboard");
  const bad = forbiddenKinds(widgets, perms);
  if (bad.length) {
    const names = bad.map((k) => widgetDef(k)?.label ?? k).join(", ");
    throw forbidden(`Your role doesn't allow these widgets: ${names}`);
  }
}

/**
 * The filter a new dashboard starts with. People who can't see others' numbers start with
 * their own tickets, so the headline numbers are theirs (as the old personal dashboard was).
 */
export function defaultFilter(perms: readonly string[]): AnalyticsFilter {
  const seesOthers = PEOPLE_PERMISSIONS.some((p) => perms.includes(p));
  return seesOthers
    ? { range: { preset: "90d" }, where: [] }
    : { range: { preset: "90d" }, where: [{ field: "assignee", op: "is", values: ["me"] }] };
}

export function newDashboard(perms: readonly string[], name: string) {
  return { name, filter: defaultFilter(perms) as Json, widgets: defaultWidgets(perms) as Json };
}

export const sharesBody = z.object({
  everyone: z.boolean().default(false),
  teams: z.array(z.uuid()).max(50).default([]),
  people: z.array(z.uuid()).max(200).default([]),
});
export type Shares = z.infer<typeof sharesBody>;

/** Widgets in a copy: only those the copier may see. */
export function usableWidgets(widgets: unknown, perms: readonly string[]) {
  const list = Array.isArray(widgets) ? (widgets as { kind: string }[]) : [];
  return list.filter((w) => !forbiddenKinds([w], perms).length) as Json;
}

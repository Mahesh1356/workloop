"use client";

import { useQuery, type QueryClient } from "@tanstack/react-query";
import { get, qs } from "@/lib/client/api";
import type { ItemDetail, ItemFilters, ItemRow, ProjectMeta } from "../types";
import type { ItemListResponse } from "@/lib/client/types";

export const itemKeys = {
  project: (key: string) => ["items", key] as const,
  list: (key: string, filters: ItemFilters = {}) => ["items", key, "list", filters] as const,
  detail: (key: string, number: number) => ["items", key, "detail", number] as const,
  meta: (key: string) => ["project-meta", key] as const,
  views: (key: string) => ["saved-views", key] as const,
  myWork: ["my-work"] as const,
  notifications: ["notifications"] as const,
};

export function filtersToQuery(f: ItemFilters): string {
  return qs({
    status: f.status,
    assignee: f.assignee,
    label: f.label,
    component: f.component,
    priority: f.priority,
    type: f.type,
    sprint: f.sprint,
    milestone: f.milestone,
    form: f.form,
    parent: f.parent,
    due_before: f.due_before,
    due_after: f.due_after,
    q: f.q?.trim() || undefined,
    wql: f.wql?.trim() || undefined,
    include_done: f.include_done === false ? "0" : undefined,
    sort: f.sort && f.sort !== "rank" ? f.sort : undefined,
    dir: f.dir,
    limit: f.limit,
    offset: f.offset,
  });
}

export function useProjectMeta(key: string | undefined) {
  return useQuery({
    queryKey: itemKeys.meta(key ?? ""),
    queryFn: ({ signal }) => get<ProjectMeta>(`/projects/${key}/items/meta`, signal),
    enabled: !!key,
    staleTime: 60_000,
  });
}

/** Ticket rows for a project. The server answers 304 when nothing changed, so polling is cheap. */
export function useItems(key: string | undefined, filters: ItemFilters = {}, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: itemKeys.list(key ?? "", filters),
    queryFn: ({ signal }) => get<ItemListResponse<ItemRow>>(`/projects/${key}/items${filtersToQuery(filters)}`, signal),
    enabled: !!key && opts.enabled !== false,
    refetchInterval: 30_000,
    placeholderData: (prev) => prev,
  });
}

export function useItem(key: string | undefined, number: number | undefined) {
  return useQuery({
    queryKey: itemKeys.detail(key ?? "", number ?? 0),
    queryFn: ({ signal }) => get<ItemDetail>(`/projects/${key}/items/${number}`, signal),
    enabled: !!key && !!number,
    refetchInterval: 30_000,
  });
}

/* ------------------------------------------------------------------ cache helpers */

export type AnyCache = { items?: ItemRow[]; item?: ItemRow; subtasks?: ItemRow[] } & Record<string, unknown>;
/** Cached query data of unknown shape, read as the ticket-bearing shapes above. */
export const asCache = (old: unknown): AnyCache | undefined => (old && typeof old === "object" ? (old as AnyCache) : undefined);

/** Merge fields into every cached copy of one ticket (lists, boards, sheet, my work). */
export function patchItemInCaches(qc: QueryClient, id: string, fields: Partial<ItemRow>) {
  const apply = (old: unknown) => {
    const o = asCache(old);
    if (!o) return old;
    let changed = false;
    const next: AnyCache = { ...o };
    if (Array.isArray(o.items)) {
      next.items = o.items.map((r) => (r.id === id ? ((changed = true), { ...r, ...fields }) : r));
    }
    if (o.item && o.item.id === id) {
      next.item = { ...o.item, ...fields };
      changed = true;
    }
    if (Array.isArray(o.subtasks)) {
      next.subtasks = o.subtasks.map((r) => (r.id === id ? ((changed = true), { ...r, ...fields }) : r));
    }
    return changed ? next : old;
  };
  qc.setQueriesData({ queryKey: ["items"] }, apply);
  qc.setQueriesData({ queryKey: itemKeys.myWork }, apply);
}

/** Highest version of a ticket found in any cache (so queued edits send the version the previous edit produced). */
export function latestVersion(qc: QueryClient, id: string, fallback: number) {
  let v = fallback;
  const look = (d: unknown) => {
    const o = asCache(d);
    if (!o) return;
    for (const r of [...(o.items ?? []), ...(o.subtasks ?? []), ...(o.item ? [o.item] : [])]) if (r?.id === id && r.version > v) v = r.version;
  };
  for (const [, d] of qc.getQueriesData({ queryKey: ["items"] })) look(d);
  for (const [, d] of qc.getQueriesData({ queryKey: itemKeys.myWork })) look(d);
  return v;
}

export function snapshot(qc: QueryClient) {
  return [...qc.getQueriesData({ queryKey: ["items"] }), ...qc.getQueriesData({ queryKey: itemKeys.myWork })];
}
export function restore(qc: QueryClient, snap: ReturnType<typeof snapshot>) {
  for (const [k, v] of snap) qc.setQueryData(k, v);
}

/** JSON with sorted keys (Postgres jsonb reorders keys). */
export function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (v && typeof v === "object") {
    const entries = Object.entries(v)
      .filter(([, val]) => val !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, val]) => `${JSON.stringify(k)}:${stableStringify(val)}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

export function sameValue(a: unknown, b: unknown) {
  if (Array.isArray(a) || Array.isArray(b)) {
    const x = [...(Array.isArray(a) ? a : [])].map(String).sort();
    const y = [...(Array.isArray(b) ? b : [])].map(String).sort();
    return x.length === y.length && x.every((v, i) => v === y[i]);
  }
  if (a && b && typeof a === "object") return stableStringify(a) === stableStringify(b);
  return (a ?? null) === (b ?? null);
}

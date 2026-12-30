"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { del, get, patch, post } from "@/lib/client/api";
import type { AnalyticsFilter } from "@/lib/shared/analytics-filter";
import { invalidateKeys } from "@/lib/client/hooks";

/** Choices for the filter builder (only what the viewer can see). */
export type AnalyticsOptions = {
  projects: { id: string; key: string; name: string; icon: string | null; color: string | null }[];
  teams: { id: string; name: string }[];
  people: { user_id: string; display_name: string; avatar_path: string | null }[];
  types: string[];
  statuses: { name: string; category: "todo" | "in_progress" | "done" }[];
  labels: { name: string; color: string }[];
  sprints: { id: string; name: string; state: "planned" | "active" | "closed"; project_key: string }[];
  milestones: { id: string; name: string; state: string; project_key: string }[];
  fields: { id: string; name: string; kind: string; options: unknown; project_key: string }[];
};

export type SavedFilter = { id: string; name: string; filter: AnalyticsFilter; version: number; created_at: string; updated_at: string };

export const ak = {
  options: ["analytics", "options"] as const,
  saved: ["analytics", "filters"] as const,
  query: (kind: string, filter: AnalyticsFilter) => ["analytics", "query", kind, filter] as const,
};

export function useAnalyticsOptions(enabled = true) {
  return useQuery({
    queryKey: ak.options,
    queryFn: ({ signal }) => get<AnalyticsOptions>("/analytics/options", signal),
    enabled,
    staleTime: 5 * 60_000,
  });
}

/** Numbers for one widget kind and filter. */
export function useAnalytics<T>(kind: string, filter: AnalyticsFilter, opts: { enabled?: boolean; limit?: number; group?: string } = {}) {
  return useQuery({
    queryKey: [...ak.query(kind, filter), opts.limit ?? null, opts.group ?? null],
    queryFn: () => post<{ kind: string; data: T }>("/analytics/query", { kind, filter, limit: opts.limit, group: opts.group }).then((r) => r.data),
    enabled: opts.enabled ?? true,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    retry: (n, e) => n < 2 && !(e as { status?: number }).status?.toString().startsWith("4"),
  });
}

export function useSavedFilters(enabled = true) {
  return useQuery({
    queryKey: ak.saved,
    queryFn: ({ signal }) => get<{ filters: SavedFilter[] }>("/analytics/filters", signal).then((r) => r.filters),
    enabled,
    staleTime: 60_000,
  });
}

export function useSaveFilter() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; filter: AnalyticsFilter }) => post<{ filter: SavedFilter }>("/analytics/filters", body).then((r) => r.filter),
    meta: { toast: { success: "Filter saved", error: "Couldn't save the filter" } },
    onSettled: () => invalidateKeys(qc, ak.saved),
  });
}

export function useUpdateFilter() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; version: number; name?: string; filter?: AnalyticsFilter }) =>
      patch<{ filter: SavedFilter }>(`/analytics/filters/${id}`, body).then((r) => r.filter),
    meta: { toast: { success: "Filter updated", error: "Couldn't update the filter" } },
    onSettled: () => invalidateKeys(qc, ak.saved),
  });
}

export function useDeleteFilter() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/analytics/filters/${id}`),
    meta: { toast: { success: "Filter deleted", error: "Couldn't delete the filter" } },
    onSettled: () => invalidateKeys(qc, ak.saved),
  });
}

/* ------------------------------------------------------------------ WL-14: person view */

export type PersonGroup = "sprint" | "month" | "year";
type Ticket = { id: string; key: string; title: string; project_key: string; number: number };
export type PersonPeriod = {
  key: string; label: string; start: string; end: string; project_key: string | null; state: string | null;
  worked_on: number; completed: number; points: number; reopened_tickets: number; reopen_count: number; carried_over: number;
};
export type PersonReport = {
  person: { user_id: string; display_name: string; avatar_path: string | null } | null;
  from: string; to: string; group: PersonGroup;
  summary: {
    finished: number; finished_points: number; reviewed: number; comments: number; commented_tickets: number;
    carried_over: number; reopened_tickets: number; reopen_count: number;
    review_wait_days: number; review_wait_tickets: number; review_wait_median: number | null;
    blocked_days: number; blocked_tickets: number;
  };
  periods: PersonPeriod[];
  finished_items: (Ticket & { points: number | null; at: string })[];
  reopened_items: (Ticket & { count: number; at: string })[];
  carried_items: (Ticket & { sprint: string; at: string })[];
  waiting_items: (Ticket & { review_days: number; blocked_days: number })[];
};

export function usePersonReport(userId: string | null, group: PersonGroup, filter: AnalyticsFilter) {
  return useQuery({
    queryKey: ["analytics", "person", userId, group, filter] as const,
    queryFn: () => post<{ report: PersonReport }>("/analytics/person", { user_id: userId, group, filter }).then((r) => r.report),
    enabled: !!userId,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    retry: (n, e) => n < 2 && !(e as { status?: number }).status?.toString().startsWith("4"),
  });
}

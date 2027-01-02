"use client";

import { useCallback, useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiClientError, del, get, patch, post, put, qs } from "@/lib/client/api";
import { EMPTY_FILTER, type AnalyticsFilter } from "@/lib/shared/analytics-filter";
import type { DashboardWidget } from "@/lib/shared/dashboard-widgets";
import type { DashFilters, DashPeople, MyDashboard, ProjectHealth } from "./types";

/** Whose numbers I may see (WL-17), and those people for the Person filter. */
export function useDashPeople(enabled = true) {
  return useQuery({
    queryKey: ["dashboard", "people"],
    queryFn: ({ signal }) => get<DashPeople>("/dashboard/people", signal),
    enabled,
    staleTime: 60_000,
  });
}

export function useHealth(project?: string, enabled = true) {
  return useQuery<ProjectHealth[]>({
    queryKey: ["dashboard", "health", project ?? null],
    queryFn: ({ signal }) => get<{ projects: ProjectHealth[] }>(`/dashboard/health${qs({ project })}`, signal).then((r) => r.projects),
    enabled,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}

export function useMyDashboard(f: Pick<DashFilters, "from" | "to">, enabled = true) {
  return useQuery({
    queryKey: ["dashboard", "me", f.from, f.to],
    queryFn: ({ signal }) => get<MyDashboard>(`/dashboard/me${qs({ from: f.from, to: f.to })}`, signal),
    enabled,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}

/* ------------------------------------------------------------------ WL-19: my dashboards */

export type DashboardShares = { everyone: boolean; teams: string[]; people: string[] };

export type Dashboard = {
  id: string;
  owner_id: string;
  /** Mine to change; otherwise shared with me (WL-20). */
  mine: boolean;
  /** Who my dashboard is shared with (mine only). */
  shares?: DashboardShares;
  /** Who shared it with me (shared only). */
  owner?: { user_id: string; display_name: string; avatar_path: string | null } | null;
  /** The dashboard new people start from. */
  is_default: boolean;
  name: string;
  filter: AnalyticsFilter;
  widgets: DashboardWidget[];
  version: number;
  created_at: string;
  updated_at: string;
};
type DashboardList = { dashboards: Dashboard[]; shared: Dashboard[]; current_id: string };
type Editable = Partial<Pick<Dashboard, "name" | "filter" | "widgets">>;

// The list is saved in the browser between visits. "v2" (WL-20 added `shared`): a list saved
// by an older version is never read back, so it can't be missing fields.
export const dk = { list: ["dashboards", "v2"] as const };

/** Stored dashboards may come from an older version: fill in what's missing. */
function tidy(d: Dashboard): Dashboard {
  const f = (d.filter ?? {}) as Partial<AnalyticsFilter>;
  return { ...d, filter: { range: f.range ?? EMPTY_FILTER.range, where: f.where ?? [] }, widgets: Array.isArray(d.widgets) ? d.widgets : [] };
}

/** When this tab last changed a dashboard; live refresh waits until its saves are done. */
let lastLocalEdit = 0;
let savesRunning = 0;
const LIVE_REFRESH_MS = 10_000;

export function useDashboards(enabled = true) {
  return useQuery({
    queryKey: dk.list,
    queryFn: ({ signal }) =>
      get<DashboardList>("/dashboards", signal).then((r) => ({ ...r, dashboards: r.dashboards.map(tidy), shared: (r.shared ?? []).map(tidy) })),
    enabled,
    // Edits are saved in the background; a refetch mid-edit would bring back the old layout.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    // Changes made elsewhere (another tab, or someone's own AI through the AI connection)
    // show up by themselves, but never while this tab has edits waiting to save.
    refetchInterval: () => (savesRunning > 0 || Date.now() - lastLocalEdit < LIVE_REFRESH_MS ? false : LIVE_REFRESH_MS),
    refetchIntervalInBackground: false,
  });
}

function writeList(qc: QueryClient, fn: (l: DashboardList) => DashboardList) {
  qc.setQueryData<DashboardList>(dk.list, (l) => (l ? fn({ ...l, shared: l.shared ?? [] }) : l));
}
function writeDash(qc: QueryClient, id: string, fn: (d: Dashboard) => Dashboard) {
  writeList(qc, (l) => ({ ...l, dashboards: l.dashboards.map((d) => (d.id === id ? fn(d) : d)) }));
}

/** Open another dashboard, and remember it for next time. */
export function useSwitchDashboard() {
  const qc = useQueryClient();
  return useCallback((id: string) => {
    writeList(qc, (l) => ({ ...l, current_id: id }));
    void put("/dashboards/current", { id }).catch(() => undefined);
  }, [qc]);
}

export function useCreateDashboard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; copy_from?: string }) => post<{ dashboard: Dashboard }>("/dashboards", body).then((r) => tidy(r.dashboard)),
    meta: { toast: { error: "Couldn't create the dashboard" } },
    onSuccess: (d) => writeList(qc, (l) => ({ ...l, dashboards: [...l.dashboards, d], current_id: d.id })),
  });
}

export function useDeleteDashboard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/dashboards/${id}`),
    meta: { toast: { loading: "Deleting the dashboard…", success: "Dashboard deleted", error: "Couldn't delete the dashboard" } },
    onSettled: () => qc.invalidateQueries({ queryKey: dk.list }),
  });
}

/** Who my dashboard is shared with (WL-20). */
export function useShareDashboard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...shares }: DashboardShares & { id: string }) =>
      put<{ shares: DashboardShares }>(`/dashboards/${id}/shares`, shares).then((r) => r.shares),
    meta: { toast: { success: "Sharing saved", error: "Couldn't save who it's shared with" } },
    onSuccess: (shares, { id }) =>
      writeDash(qc, id, (d) => ({ ...d, shares, is_default: shares.everyone ? d.is_default : false })),
  });
}

/** Admins: the dashboard new people start from. */
export function useSetDefaultDashboard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string | null) => put("/dashboards/default", { id }),
    meta: { toast: { success: "Default dashboard saved", error: "Couldn't set the default dashboard" } },
    onSuccess: (_r, id) =>
      writeList(qc, (l) => ({
        ...l,
        dashboards: l.dashboards.map((d) => ({ ...d, is_default: d.id === id })),
        shared: l.shared.map((d) => ({ ...d, is_default: d.id === id })),
      })),
  });
}

/**
 * Change a dashboard at once on screen and save it shortly after. Quick changes (dragging,
 * resizing, filters) are grouped into one save; a save waits for the one before it.
 */
export function useDashboardEdits() {
  const qc = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [saver] = useState(() => createSaver(qc, setSaving));
  // Leaving the page saves what's waiting.
  useEffect(() => () => saver.flushAll(), [saver]);
  return { change: saver.change, saving };
}

function createSaver(qc: QueryClient, setSaving: (v: boolean) => void) {
  const pending = new Map<string, Editable>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const inflight = new Set<string>();

  async function flush(id: string): Promise<void> {
    if (inflight.has(id)) return; // runs again when the current save ends
    const fields = pending.get(id);
    if (!fields) return;
    pending.delete(id);
    const cur = qc.getQueryData<DashboardList>(dk.list)?.dashboards.find((d) => d.id === id);
    if (!cur) return;
    inflight.add(id);
    savesRunning++;
    setSaving(true);
    try {
      const { dashboard } = await patch<{ dashboard: Dashboard }>(`/dashboards/${id}`, { version: cur.version, ...fields });
      // Keep what's on screen (it may have changed meanwhile); take the new version.
      writeDash(qc, id, (d) => ({ ...d, version: dashboard.version, updated_at: dashboard.updated_at }));
    } catch (e) {
      const conflict = e instanceof ApiClientError && e.status === 409;
      toast.error(conflict ? "This dashboard was changed in another tab. Showing the latest." : "Couldn't save the dashboard", {
        description: conflict || !(e instanceof Error) ? undefined : e.message,
      });
      pending.delete(id);
      await qc.invalidateQueries({ queryKey: dk.list });
    } finally {
      inflight.delete(id);
      savesRunning--;
      lastLocalEdit = Date.now();
      setSaving(inflight.size > 0);
      if (pending.has(id)) void flush(id);
    }
  }

  return {
    change(id: string, fields: Editable) {
      lastLocalEdit = Date.now();
      void qc.cancelQueries({ queryKey: dk.list });
      writeDash(qc, id, (d) => ({ ...d, ...fields }));
      pending.set(id, { ...pending.get(id), ...fields });
      clearTimeout(timers.get(id));
      timers.set(id, setTimeout(() => void flush(id), 500));
    },
    flushAll() {
      timers.forEach(clearTimeout);
      timers.clear();
      for (const id of [...pending.keys()]) void flush(id);
    },
  };
}

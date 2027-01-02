"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, get } from "@/lib/client/api";
import type { DashboardWidget } from "@/lib/shared/dashboard-widgets";

/** My own arrangement, the same on every project (tab order, overview widgets). */
export type UiLayout = { project_tabs: string[] | null; project_overview: DashboardWidget[] | null; my_work: DashboardWidget[] | null };

export const layoutKey = ["ui-layout", "v1"] as const;

export function useUiLayout() {
  return useQuery({
    queryKey: layoutKey,
    queryFn: ({ signal }) => get<UiLayout>("/me/layout", signal),
    // Changed only here: a refetch mid-drag would put things back.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

/**
 * Save part of the layout. Shows at once; saves run one after another (same scope), so a
 * quick second change never lands before the first.
 */
export function useSaveUiLayout() {
  const qc = useQueryClient();
  return useMutation({
    scope: { id: "ui-layout" },
    mutationFn: (body: Partial<UiLayout>) => api<UiLayout>("/me/layout", { method: "PATCH", body, quiet: true }),
    onMutate: (body) => {
      const prev = qc.getQueryData<UiLayout>(layoutKey);
      qc.setQueryData<UiLayout>(layoutKey, { project_tabs: null, project_overview: null, my_work: null, ...prev, ...body });
      return { prev };
    },
    onError: (_e, _b, ctx) => {
      if (ctx?.prev) qc.setQueryData(layoutKey, ctx.prev);
    },
    meta: { toast: { error: "Couldn't save your layout" } },
  });
}

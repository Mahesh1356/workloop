"use client";

import { useQuery } from "@tanstack/react-query";
import { get } from "@/lib/client/api";
import type { Enum } from "@/lib/client/types";

/** One of a project's own priorities (Project settings › Priorities). */
export type PriorityLook = {
  id: string;
  project_id: string;
  name: string;
  color: string;
  icon: string;
  /** The standard level it counts as for sorting, filters and dashboards. */
  level: Enum<"priority">;
  position: number;
};

export const prioritiesKey = ["priorities"] as const;

/** Every priority of every project you can see. Loaded once and shared by every priority icon. */
export function usePriorityList() {
  return useQuery({
    queryKey: prioritiesKey,
    queryFn: ({ signal }) => get<{ items: PriorityLook[] }>("/priorities", signal).then((r) => r.items),
    staleTime: 5 * 60_000,
  });
}

/** The look of one ticket's priority, or undefined while loading or for tickets without one. */
export function usePriorityLook(id: string | null | undefined): PriorityLook | undefined {
  const { data } = usePriorityList();
  return id ? data?.find((p) => p.id === id) : undefined;
}

/** A project's priorities in their order. */
export function useProjectPriorities(projectId: string | null | undefined): PriorityLook[] | undefined {
  const { data } = usePriorityList();
  return projectId && data ? data.filter((p) => p.project_id === projectId) : undefined;
}

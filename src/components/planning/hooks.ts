"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { del, get, patch, post, qs } from "@/lib/client/api";
import type {
  BacklogData,
  BoardData,
  BoardFilters,
  BurndownData,
  Card,
  EpicRollup,
  MilestoneDetail,
  MilestoneRow,
  MilestonesData,
  SprintRow,
  SprintsData,
} from "./types";

export const pk = {
  all: ["planning"] as const,
  board: (key: string, sprint: string, f: BoardFilters) => ["planning", "board", key, sprint, f] as const,
  boardPrefix: (key: string) => ["planning", "board", key] as const,
  backlog: (key: string) => ["planning", "backlog", key] as const,
  sprints: (key: string) => ["planning", "sprints", key] as const,
  burndown: (id: string) => ["planning", "burndown", id] as const,
  milestones: (key: string) => ["planning", "milestones", key] as const,
  milestone: (id: string) => ["planning", "milestone", id] as const,
  epics: (key: string) => ["planning", "epics", key] as const,
};

/** Refresh every planning view (board, backlog, sprints, milestones) plus project-level caches. */
export function invalidatePlanning(qc: QueryClient, key?: string) {
  void qc.invalidateQueries({ queryKey: pk.all });
  if (key) void qc.invalidateQueries({ queryKey: ["project", key] });
}

const LIVE = 15_000; // board/list pages refresh every few seconds and on focus

export function useBoard(key: string, sprint: string, filters: BoardFilters, paused = false) {
  return useQuery({
    queryKey: pk.board(key, sprint, filters),
    queryFn: ({ signal }) =>
      get<BoardData>(
        `/projects/${encodeURIComponent(key)}/board${qs({
          sprint,
          assignee: filters.assignees,
          label: filters.labels,
          component: filters.components,
          priority: filters.priorities,
          type: filters.types,
          q: filters.q.trim() || undefined,
          blocked: filters.blocked ? "1" : undefined,
        })}`,
        signal,
      ),
    refetchInterval: paused ? false : LIVE,
    placeholderData: (prev) => prev,
    select: filters.fromForm ? (d: BoardData) => ({ ...d, items: d.items.filter((c) => c.form_id) }) : undefined,
  });
}

export function useBacklog(key: string, paused = false) {
  return useQuery({
    queryKey: pk.backlog(key),
    queryFn: ({ signal }) => get<BacklogData>(`/projects/${encodeURIComponent(key)}/backlog`, signal),
    refetchInterval: paused ? false : LIVE,
  });
}

export function useSprints(key: string) {
  return useQuery({ queryKey: pk.sprints(key), queryFn: ({ signal }) => get<SprintsData>(`/projects/${encodeURIComponent(key)}/sprints`, signal) });
}

export function useBurndown(id: string | null | undefined) {
  return useQuery({
    queryKey: pk.burndown(id ?? ""),
    queryFn: ({ signal }) => get<BurndownData>(`/sprints/${id}/burndown`, signal),
    enabled: !!id,
  });
}

export function useMilestones(key: string) {
  return useQuery({ queryKey: pk.milestones(key), queryFn: ({ signal }) => get<MilestonesData>(`/projects/${encodeURIComponent(key)}/milestones`, signal) });
}

export function useMilestone(id: string | null | undefined) {
  return useQuery({
    queryKey: pk.milestone(id ?? ""),
    queryFn: ({ signal }) => get<MilestoneDetail>(`/milestones/${id}`, signal),
    enabled: !!id,
  });
}

export function useEpics(key: string) {
  return useQuery({
    queryKey: pk.epics(key),
    queryFn: ({ signal }) => get<{ epics: EpicRollup[] }>(`/projects/${encodeURIComponent(key)}/epics`, signal).then((r) => r.epics),
  });
}

export type MoveBody = {
  version: number;
  status_id?: string;
  rank_before_id?: string | null;
  rank_after_id?: string | null;
  sprint_id?: string | null;
};

export function moveItem(id: string, body: MoveBody) {
  return post<{ item: Partial<Card> & { id: string; version: number; rank: string } }>(`/items/${id}/move`, body).then((r) => r.item);
}

export function useMoveToSprint(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { item_ids: string[]; sprint_id: string | null }) =>
      post<{ moved: number }>(`/projects/${encodeURIComponent(key)}/backlog/move-to-sprint`, b),
    onSettled: () => invalidatePlanning(qc, key),
  });
}

export type SprintInput = { name?: string; goal?: string | null; start_date?: string | null; end_date?: string | null; capacity_points?: number | null };

export function useCreateSprint(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: SprintInput) => post<{ sprint: SprintRow }>(`/projects/${encodeURIComponent(key)}/sprints`, b).then((r) => r.sprint),
    onSettled: () => invalidatePlanning(qc, key),
  });
}

export function useUpdateSprint(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...b }: SprintInput & { id: string; version: number }) => patch<{ sprint: SprintRow }>(`/sprints/${id}`, b).then((r) => r.sprint),
    onSettled: () => invalidatePlanning(qc, key),
  });
}

export function useDeleteSprint(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/sprints/${id}`),
    onSettled: () => invalidatePlanning(qc, key),
  });
}

export function useStartSprint(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...b }: { id: string; start_date?: string; end_date?: string }) =>
      post<{ sprint: SprintRow }>(`/sprints/${id}/start`, b).then((r) => r.sprint),
    onSettled: () => invalidatePlanning(qc, key),
  });
}

export function useCompleteSprint(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, target }: { id: string; target: string | null }) =>
      post<{ sprint: SprintRow; moved: number; done: number; target_sprint: SprintRow | null }>(`/sprints/${id}/complete`, { target }),
    onSettled: () => invalidatePlanning(qc, key),
  });
}

export type MilestoneInput = { name?: string; description?: string | null; target_date?: string | null; state?: MilestoneRow["state"] };

export function useSaveMilestone(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version, ...b }: MilestoneInput & { id?: string; version?: number }) =>
      id
        ? patch<{ milestone: MilestoneRow }>(`/milestones/${id}`, { version, ...b }).then((r) => r.milestone)
        : post<{ milestone: MilestoneRow }>(`/projects/${encodeURIComponent(key)}/milestones`, b).then((r) => r.milestone),
    onSettled: () => invalidatePlanning(qc, key),
  });
}

export function useDeleteMilestone(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/milestones/${id}`),
    onSettled: () => invalidatePlanning(qc, key),
  });
}

/** Inline quick add (the tickets API owns POST /projects/[key]/items). */
export function useQuickAdd(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { title: string; status_id?: string; type_id?: string; sprint_id?: string | null }) =>
      post<unknown>(`/projects/${encodeURIComponent(key)}/items`, b),
    onSettled: () => invalidatePlanning(qc, key),
  });
}

export function errorText(e: unknown, fallback = "Something went wrong") {
  return e instanceof Error && e.message ? e.message : fallback;
}

"use client";

import { useInfiniteQuery, useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useMemo } from "react";
import { errorText } from "@/lib/client/action-toast";
import { ApiClientError, del, get, patch, post, qs } from "@/lib/client/api";
import { qk } from "@/lib/client/hooks";
import type { Enum, Row } from "@/lib/client/types";
import { prioritiesKey } from "@/components/common/priorities";
import { pk } from "@/components/planning/hooks";

// ---------------------------------------------------------------------------
// Types (stable: other features import these)
// ---------------------------------------------------------------------------
export type ProjectRole = Enum<"project_role">;
export type ProjectStatus = Row<"statuses">;
export type ProjectType = Row<"work_item_types">;
export type ProjectLabel = Row<"labels">;
export type ProjectPriority = Row<"project_priorities">;
export type FieldOption = { id: string; label: string; color?: string | null };
export type ProjectField = Omit<Row<"custom_fields">, "options"> & { options: FieldOption[] };
export type ProjectMember = {
  id: string;
  role: ProjectRole;
  role_id: string | null;
  version: number;
  created_at: string;
  user_id: string | null;
  team_id: string | null;
  user: {
    user_id: string;
    display_name: string;
    email: string | null;
    avatar_path: string | null;
    workspace_role: Enum<"workspace_role"> | null;
    deactivated: boolean;
  } | null;
  team: { id: string; name: string; member_count: number } | null;
};

/** Payload of GET /api/v1/projects/[key]: everything a project screen needs. */
export type ProjectDetail = {
  project: Row<"projects">;
  my_role: ProjectRole;
  /** What the caller's project role allows (see src/lib/shared/permissions.ts). */
  my_permissions: string[];
  via_alias: boolean;
  lead: { user_id: string; display_name: string; avatar_path: string | null } | null;
  statuses: ProjectStatus[];
  types: ProjectType[];
  labels: ProjectLabel[];
  /** The project's own priorities in order (Project settings › Priorities). */
  priorities: ProjectPriority[];
  fields: ProjectField[];
  members: ProjectMember[];
};

export type ProjectOverviewRow = {
  id: string;
  key: string;
  name: string;
  icon: string | null;
  color: string | null;
  visibility: Enum<"visibility">;
  method: Enum<"project_method">;
  description: string | null;
  lead_id: string | null;
  lead_name: string | null;
  lead_avatar: string | null;
  archived_at: string | null;
  deleted_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  my_role: ProjectRole | null;
  open_count: number;
  done_count: number;
  total_count: number;
  member_count: number;
};

export type ProjectSummaryPayload = {
  summary: { total: number; todo: number; in_progress: number; done: number; blocked: number; overdue: number; points_total: number; points_done: number };
  by_status: { status_id: string; name: string; category: Enum<"status_category">; color: string | null; count: number }[];
  active_sprint: {
    id: string;
    name: string;
    goal: string | null;
    start_at: string | null;
    end_at: string | null;
    started_at: string | null;
    capacity_points: number | null;
    snapshot: { day: string; remaining_points: number; done_points: number; total_points: number } | null;
    live: { total: number; done: number; points_total: number; points_done: number };
  } | null;
  milestones: { id: string; name: string; target_date: string | null; state: Enum<"milestone_state">; total: number; done: number; points_total: number; points_done: number }[];
  workload: { assignee_id: string | null; display_name: string | null; avatar_path: string | null; todo: number; in_progress: number; done: number; open_points: number }[];
};

export type ActivityRow = {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  work_item_id: string | null;
  summary: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  created_at: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_avatar: string | null;
  item_number: number | null;
  item_title: string | null;
};

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------
export const projectKeys = {
  detail: (key: string) => qk.project(key.toUpperCase()),
  summary: (key: string) => ["project", key.toUpperCase(), "summary"] as const,
  activity: (key: string) => ["project", key.toUpperCase(), "activity"] as const,
  overviewList: ["projects", "overview"] as const,
};

/** The project payload (project, my_role, statuses, types, labels, fields, members). Cached and shared by all project screens. */
export function useProject(key: string | undefined) {
  return useQuery({
    queryKey: projectKeys.detail(key ?? ""),
    queryFn: ({ signal }) => get<ProjectDetail>(`/projects/${encodeURIComponent(key!)}`, signal),
    enabled: !!key,
    staleTime: 30_000,
    retry: (n, e) => !(e instanceof ApiClientError && (e.status === 404 || e.status === 403)) && n < 2,
  });
}

export function useProjectSummary(key: string | undefined) {
  return useQuery({
    queryKey: projectKeys.summary(key ?? ""),
    queryFn: ({ signal }) => get<ProjectSummaryPayload>(`/projects/${encodeURIComponent(key!)}/summary`, signal),
    enabled: !!key,
    staleTime: 15_000,
  });
}

/** Project activity, newest first, a page at a time. Each page size is its own cache entry. */
export function useProjectActivity(key: string | undefined, limit = 20) {
  return useInfiniteQuery({
    queryKey: [...projectKeys.activity(key ?? ""), limit],
    enabled: !!key,
    initialPageParam: null as null | { before_at: string; before_id: string },
    queryFn: ({ pageParam, signal }) =>
      get<{ activity: ActivityRow[]; next: { before_at: string; before_id: string } | null }>(
        `/projects/${encodeURIComponent(key!)}/activity${qs({ limit, before_at: pageParam?.before_at, before_id: pageParam?.before_id })}`,
        signal,
      ),
    getNextPageParam: (last) => last.next,
    staleTime: 15_000,
  });
}

export function useProjectsOverview() {
  return useQuery({
    queryKey: projectKeys.overviewList,
    queryFn: ({ signal }) => get<{ projects: ProjectOverviewRow[] }>("/projects?view=overview", signal).then((r) => r.projects),
  });
}

/** Teams, if the workspace teams API exists (it may not in every build). */
export function useTeamsOptional() {
  return useQuery({
    queryKey: ["teams"],
    queryFn: async ({ signal }) => {
      try {
        const r = await get<{ teams: { id: string; name: string; member_count?: number }[] }>("/teams", signal);
        return r.teams ?? [];
      } catch (e) {
        if (e instanceof ApiClientError && (e.status === 404 || e.status === 403 || e.status === 405)) return [];
        throw e;
      }
    },
    retry: false,
    staleTime: 5 * 60_000,
  });
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------
export function errorMessage(e: unknown) {
  if (e instanceof ApiClientError) {
    if (e.code === "version_conflict") return "Someone else changed this a moment ago. We reloaded the latest version, please try again.";
    return e.message;
  }
  return e instanceof Error ? e.message : "Something went wrong";
}

/** Invalidate everything that shows this project (detail, summary, lists, sidebar). */
export function useInvalidateProject() {
  const qc = useQueryClient();
  return (key: string) =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["project", key.toUpperCase()] }),
      qc.invalidateQueries({ queryKey: qk.projects }),
      qc.invalidateQueries({ queryKey: prioritiesKey }),
      qc.invalidateQueries({ queryKey: pk.boardPrefix(key.toUpperCase()) }),
    ]);
}

type Method = "post" | "patch" | "del";
const call = <T>(m: Method, path: string, body?: unknown) =>
  m === "post" ? post<T>(path, body) : m === "patch" ? patch<T>(path, body) : del<T>(path, body);

/**
 * Generic project write: runs the call, refreshes the project and shows one toast
 * that updates in place (success when `success` is given or for a plain save,
 * always on error). `pendingVars` lists the variables of calls still running, so a
 * row can show it is saving: `m.pendingVars.some((v) => v.s.id === row.id)`.
 */
export function useProjectMutation<V>(
  key: string,
  fn: (v: V) => { method: Method; path: string; body?: unknown },
  opts?: { success?: string | false | ((v: V) => string); error?: string; loading?: string | ((v: V) => string) },
) {
  const invalidate = useInvalidateProject();
  const id = useId();
  const mutationKey = useMemo(() => ["project-write", key, id], [key, id]);
  const m = useMutation({
    mutationKey,
    mutationFn: async (v: V) => {
      const c = fn(v);
      return call<unknown>(c.method, `/projects/${encodeURIComponent(key)}${c.path}`, c.body);
    },
    meta: {
      toast: {
        loading: opts?.loading as ((v: never) => string) | string | undefined,
        success: (_d: unknown, v: V) => {
          if (opts?.success === false) return false;
          if (opts?.success) return typeof opts.success === "function" ? opts.success(v) : opts.success;
          return fn(v).method === "patch" ? "Saved" : false;
        },
        error: (e: unknown) => (e instanceof ApiClientError && e.code === "version_conflict" ? errorMessage(e) : errorText(e, opts?.error ?? "Couldn't save")),
      },
    },
    onSettled: () => invalidate(key),
  });
  const pendingVars = useMutationState({ filters: { mutationKey, status: "pending" }, select: (x) => x.state.variables as V });
  return Object.assign(m, { pendingVars });
}

export function canEdit(role: ProjectRole | null | undefined) {
  return role === "admin" || role === "member";
}
export function isProjectAdmin(role: ProjectRole | null | undefined) {
  return role === "admin";
}

"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { get, qs } from "@/lib/client/api";
import type { DashFilters, DashPeople, MyDashboard, Overdue, ProjectHealth, Throughput, WorkloadRow } from "./types";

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

export function useWorkload(f: DashFilters, enabled = true) {
  return useQuery({
    queryKey: ["dashboard", "workload", f],
    queryFn: ({ signal }) => get<{ from: string; to: string; people: WorkloadRow[] }>(`/dashboard/workload${qs(f)}`, signal),
    enabled,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}

export function useThroughput(f: DashFilters, enabled = true) {
  return useQuery({
    queryKey: ["dashboard", "throughput", f],
    queryFn: ({ signal }) => get<Throughput>(`/dashboard/throughput${qs(f)}`, signal),
    enabled,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}

export function useOverdue(f: Pick<DashFilters, "project" | "person">, enabled = true) {
  return useQuery({
    queryKey: ["dashboard", "overdue", f.project ?? null, f.person ?? null],
    queryFn: ({ signal }) => get<Overdue>(`/dashboard/overdue${qs({ project: f.project, person: f.person })}`, signal),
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

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { errorText } from "@/lib/client/action-toast";
import { toast } from "sonner";
import { del, get, patch, post, put } from "@/lib/client/api";
import type { ProjectMeta, SavedView } from "../types";
import { itemKeys } from "./queries";

/** "Blocks" links between this project's tickets (Timeline dependency arrows). */
export function useProjectLinks(key: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["items", key ?? "", "links"],
    queryFn: ({ signal }) => get<{ links: { id: string; from_id: string; to_id: string; kind: "blocks" }[] }>(`/projects/${key}/links`, signal).then((r) => r.links),
    enabled: !!key && enabled,
    refetchInterval: 60_000,
  });
}

export type CapacityRow = { id: string; user_id: string; sprint_id: string | null; points: number | null; hours: number | null; version: number };
export type TimeOff = { id: string; user_id: string; starts_on: string; ends_on: string; note: string | null };
export type WorkloadData = { capacity: CapacityRow[]; time_off: TimeOff[]; member_ids: string[]; can_set_capacity: boolean };

/** Capacity, time off and members for the Workload view. */
export function useWorkload(key: string | undefined, from: string, to: string) {
  return useQuery({
    queryKey: ["workload", key ?? "", from, to],
    queryFn: ({ signal }) => get<WorkloadData>(`/projects/${key}/workload?from=${from}&to=${to}`, signal),
    enabled: !!key,
    placeholderData: (prev) => prev,
  });
}

export function useWorkloadMutations(key: string) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: ["workload", key] });
  const setCapacity = useMutation({
    mutationFn: (body: { user_id: string; sprint_id?: string | null; points: number | null; hours: number | null }) => put<{ capacity: CapacityRow | null }>(`/projects/${key}/capacity`, body),
    onSuccess: done,
    onError: (e) => toast.error(errorText(e, "Couldn't save capacity")),
  });
  const addTimeOff = useMutation({
    mutationFn: (body: { user_id?: string; starts_on: string; ends_on: string; note?: string | null }) => post<{ time_off: TimeOff }>("/time-off", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workload"] }),
    onError: (e) => toast.error(errorText(e, "Couldn't add time off")),
  });
  const removeTimeOff = useMutation({
    mutationFn: (id: string) => del(`/time-off/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workload"] }),
    onError: (e) => toast.error(errorText(e, "Couldn't remove time off")),
  });
  return { setCapacity, addTimeOff, removeTimeOff };
}

export function useSavedViews(key: string | undefined) {
  return useQuery({
    queryKey: itemKeys.views(key ?? ""),
    queryFn: ({ signal }) => get<{ views: SavedView[] }>(`/projects/${key}/views`, signal).then((r) => r.views),
    enabled: !!key,
  });
}

export function useSavedViewMutations(key: string) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: itemKeys.views(key) });
  const create = useMutation({
    mutationFn: (body: Pick<SavedView, "name" | "shared" | "filters" | "columns"> & { view_type?: SavedView["view_type"] }) => post<{ view: SavedView }>(`/projects/${key}/views`, body),
    onSuccess: done,
    onError: (e) => toast.error(errorText(e, "Couldn't save view")),
  });
  const update = useMutation({
    mutationFn: ({ id, ...body }: Partial<SavedView> & { id: string; version: number }) => patch<{ view: SavedView }>(`/projects/${key}/views/${id}`, body),
    onSuccess: done,
    onError: (e) => toast.error(errorText(e, "Couldn't update view")),
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`/projects/${key}/views/${id}`),
    onSuccess: done,
    onError: (e) => toast.error(errorText(e, "Couldn't delete view")),
  });
  return { create, update, remove };
}

export function useCreateLabel(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => post<{ label: { id: string; name: string; color: string } }>(`/projects/${key}/items/labels`, { name }),
    onSuccess: ({ label }) => {
      qc.setQueryData<ProjectMeta>(itemKeys.meta(key), (old) => (old ? { ...old, labels: [...old.labels, label].sort((a, b) => a.name.localeCompare(b.name)) } : old));
      toast.success(`Label "${label.name}" created`);
    },
    onError: (e) => toast.error(errorText(e, "Couldn't create label")),
  });
}

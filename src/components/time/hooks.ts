"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { del, get, patch, post } from "@/lib/client/api";

export type Worklog = {
  id: string;
  work_item_id: string;
  user_id: string;
  minutes: number;
  spent_on: string;
  note: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  user: { user_id: string; display_name: string; avatar_path: string | null } | null;
};
export type WorklogList = { items: Worklog[]; total_minutes: number; estimate_hours: number | null; by_person: { user_id: string; minutes: number }[] };

export const timeKeys = { item: (id: string) => ["worklogs", id] as const };

/** WL-24: a ticket's time logs. */
export function useWorklogs(itemId: string) {
  return useQuery({ queryKey: timeKeys.item(itemId), queryFn: ({ signal }) => get<WorklogList>(`/items/${itemId}/worklogs`, signal) });
}

export type WorklogInput = { minutes: number; spent_on: string; note: string | null };

export function useSaveWorklog(itemId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: WorklogInput & { id?: string; version?: number }) =>
      v.id ? patch<{ worklog: Worklog }>(`/worklogs/${v.id}`, { minutes: v.minutes, spent_on: v.spent_on, note: v.note, version: v.version }) : post<{ worklog: Worklog }>(`/items/${itemId}/worklogs`, v),
    onSettled: () => qc.invalidateQueries({ queryKey: timeKeys.item(itemId) }),
  });
}

export function useDeleteWorklog(itemId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/worklogs/${id}`),
    onSettled: () => qc.invalidateQueries({ queryKey: timeKeys.item(itemId) }),
  });
}

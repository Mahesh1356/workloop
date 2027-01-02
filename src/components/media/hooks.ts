"use client";

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { errorText } from "@/lib/client/action-toast";
import { api, get, patch, post, qs } from "@/lib/client/api";
import type { AttachedFile, MediaFilters, MediaItem, MediaPage, StorageStats } from "./types";

export const mediaKeys = {
  all: ["media"] as const,
  list: (f: MediaFilters) => ["media", "list", f] as const,
  files: (target: string) => ["media", "files", target] as const,
  storage: ["media", "storage"] as const,
};

const PAGE = 50;

export function useMediaList(f: MediaFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: mediaKeys.list(f),
    enabled,
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam, signal }) =>
      get<MediaPage>(
        `/media${qs({ ...f, unused: f.unused ? "1" : undefined, limit: PAGE, offset: pageParam })}`,
        signal,
      ),
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
  });
}

export function useStorageStats(enabled = true) {
  return useQuery({
    queryKey: mediaKeys.storage,
    enabled,
    queryFn: ({ signal }) => get<StorageStats>("/admin/storage", signal),
    staleTime: 60_000,
  });
}

export type FilesTarget = { workItemId: string } | { docId: string };
const targetKey = (t: FilesTarget) => ("workItemId" in t ? `item:${t.workItemId}` : `doc:${t.docId}`);

export function useAttachedFiles(target: FilesTarget) {
  return useQuery({
    queryKey: mediaKeys.files(targetKey(target)),
    queryFn: ({ signal }) => get<{ files: AttachedFile[]; linked: AttachedFile[] }>(`/files${qs(target)}`, signal),
    staleTime: 30_000,
  });
}

export function useInvalidateMedia() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: mediaKeys.all });
}

type DeleteResult = { deleted: string[]; skipped: string[]; freed_bytes: number; storage_ok: boolean };

export function useDeleteMedia() {
  const invalidate = useInvalidateMedia();
  return useMutation({
    mutationFn: ({ ids, note }: { ids: string[]; note?: string | null }) =>
      ids.length === 1
        ? api<DeleteResult>(`/files/${ids[0]}`, { method: "DELETE", body: { note: note ?? null } })
        : api<DeleteResult>("/media", { method: "DELETE", body: { ids, note: note ?? null } }),
    onSettled: invalidate,
  });
}

export function useSetNotes() {
  const invalidate = useInvalidateMedia();
  return useMutation({
    mutationFn: ({ ids, note }: { ids: string[]; note: string | null }) =>
      ids.length === 1 ? patch(`/files/${ids[0]}`, { note }) : patch<{ updated: string[]; skipped: string[] }>("/media", { ids, note }),
    onSettled: invalidate,
    onError: (e: Error) => toast.error(errorText(e, "Couldn't save the note")),
  });
}

export function useLinkMedia() {
  const invalidate = useInvalidateMedia();
  return useMutation({
    mutationFn: ({ id, target }: { id: string; target: FilesTarget }) => post(`/media/${id}/links`, target),
    onSettled: invalidate,
  });
}

export function useUnlinkMedia() {
  const invalidate = useInvalidateMedia();
  return useMutation({
    mutationFn: ({ id, linkId }: { id: string; linkId: string }) => api(`/media/${id}/links/${linkId}`, { method: "DELETE" }),
    meta: { busy: "Unlinking the file…" },
    onSettled: invalidate,
    onError: (e: Error) => toast.error(errorText(e, "Couldn't unlink the file")),
  });
}

export type { MediaItem };

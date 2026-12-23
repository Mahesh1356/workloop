"use client";

import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { errorText } from "@/lib/client/action-toast";
import { toast } from "sonner";
import { ApiClientError, del, get, patch, post } from "@/lib/client/api";
import { qk } from "@/lib/client/hooks";
import type { DocDetail, DocVersion, RecentDoc, SpaceDetail, SpaceOverviewRow, TreeDoc } from "./types";

export const docKeys = {
  overview: ["spaces", "overview"] as const,
  space: (id: string) => ["space", id] as const,
  doc: (id: string) => ["doc", id] as const,
  versions: (id: string) => ["doc", id, "versions"] as const,
  version: (docId: string, id: string) => ["doc", docId, "version", id] as const,
  recent: ["docs", "recent"] as const,
};

export function errorMessage(e: unknown) {
  if (e instanceof ApiClientError) return e.message;
  return e instanceof Error ? e.message : "Something went wrong";
}

export function useSpacesOverview() {
  return useQuery({
    queryKey: docKeys.overview,
    queryFn: ({ signal }) => get<{ spaces: SpaceOverviewRow[] }>("/spaces?view=overview", signal).then((r) => r.spaces),
  });
}

export function useRecentDocs() {
  return useQuery({
    queryKey: docKeys.recent,
    queryFn: ({ signal }) => get<{ docs: RecentDoc[] }>("/docs?recent=1&limit=8", signal).then((r) => r.docs),
  });
}

export function useSpace(id: string | undefined) {
  return useQuery({
    queryKey: docKeys.space(id ?? ""),
    queryFn: ({ signal }) => get<SpaceDetail>(`/spaces/${id}`, signal),
    enabled: !!id,
    retry: (n, e) => !(e instanceof ApiClientError && (e.status === 404 || e.status === 403)) && n < 2,
  });
}

export function useDoc(id: string | undefined) {
  return useQuery({
    queryKey: docKeys.doc(id ?? ""),
    queryFn: ({ signal }) => get<DocDetail>(`/docs/${id}`, signal),
    enabled: !!id,
    // The live editor keeps the page current; refetching on focus only refreshes metadata.
    staleTime: 30_000,
    retry: (n, e) => !(e instanceof ApiClientError && (e.status === 404 || e.status === 403)) && n < 2,
  });
}

export function useVersions(docId: string, enabled: boolean) {
  return useQuery({
    queryKey: docKeys.versions(docId),
    queryFn: ({ signal }) => get<{ versions: DocVersion[]; has_more: boolean }>(`/docs/${docId}/versions`, signal),
    enabled,
  });
}

/** Refresh the lists that show spaces and pages. */
export function useInvalidateDocs() {
  const qc = useQueryClient();
  return (spaceId?: string) => {
    if (spaceId) void qc.invalidateQueries({ queryKey: docKeys.space(spaceId) });
    void qc.invalidateQueries({ queryKey: docKeys.overview });
    void qc.invalidateQueries({ queryKey: docKeys.recent });
    void qc.invalidateQueries({ queryKey: qk.spaces });
  };
}

/** Optimistically patch one row of a space's tree. */
export function usePatchTree() {
  const qc = useQueryClient();
  return (spaceId: string, fn: (docs: TreeDoc[]) => TreeDoc[]) => {
    qc.setQueryData<SpaceDetail>(docKeys.space(spaceId), (d) => (d ? { ...d, docs: fn(d.docs) } : d));
  };
}

export function useCreateDoc(spaceId: string) {
  const invalidate = useInvalidateDocs();
  return useMutation({
    mutationKey: ["docs-create", spaceId],
    mutationFn: (v: { parent_id?: string | null; after_id?: string | null; title?: string }) =>
      post<{ doc: TreeDoc & { space_id: string } }>("/docs", { space_id: spaceId, ...v }),
    onSuccess: (_r, v) => {
      toast.success(v.parent_id ? "Sub-page created" : "Page created");
      invalidate(spaceId);
    },
    onError: (e) => toast.error(errorText(e, "Couldn't create the page")),
  });
}

export function useRenameDoc(spaceId: string) {
  const qc = useQueryClient();
  const patchTree = usePatchTree();
  return useMutation({
    mutationKey: ["docs-rename", spaceId],
    mutationFn: (v: { id: string; title?: string; icon?: string | null }) =>
      patch<{ doc: { id: string; title: string; icon: string | null; version: number } }>(`/docs/${v.id}`, { title: v.title, icon: v.icon }),
    onMutate: (v) => {
      patchTree(spaceId, (docs) => docs.map((d) => (d.id === v.id ? { ...d, ...(v.title !== undefined ? { title: v.title } : {}), ...(v.icon !== undefined ? { icon: v.icon } : {}) } : d)));
      qc.setQueryData<DocDetail>(docKeys.doc(v.id), (d) =>
        d ? { ...d, doc: { ...d.doc, ...(v.title !== undefined ? { title: v.title } : {}), ...(v.icon !== undefined ? { icon: v.icon } : {}) } } : d,
      );
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: docKeys.recent }),
    onError: (e) => {
      toast.error(errorText(e, "Couldn't rename the page"));
      void qc.invalidateQueries({ queryKey: docKeys.space(spaceId) });
    },
  });
}

export function useMoveDoc(spaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["docs-move", spaceId],
    mutationFn: (v: { id: string; parent_id: string | null; after_id: string | null; before_id: string | null }) =>
      post<{ doc: { id: string; parent_id: string | null; position: string } }>(`/docs/${v.id}/move`, v),
    onSuccess: ({ doc }) => {
      qc.setQueryData<SpaceDetail>(docKeys.space(spaceId), (d) =>
        d ? { ...d, docs: d.docs.map((x) => (x.id === doc.id ? { ...x, parent_id: doc.parent_id, position: doc.position } : x)) } : d,
      );
      toast.success("Page moved", { id: `doc-move-${doc.id}` });
    },
    onError: (e, v) => {
      toast.error(errorText(e, "Couldn't move the page"), { id: `doc-move-${v.id}` });
      void qc.invalidateQueries({ queryKey: docKeys.space(spaceId) });
    },
  });
}

export function useTrashDoc(spaceId: string) {
  const invalidate = useInvalidateDocs();
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["docs-trash", spaceId],
    mutationFn: (id: string) => del<{ trashed: number }>(`/docs/${id}`),
    onSuccess: (_r, id) => {
      invalidate(spaceId);
      void qc.invalidateQueries({ queryKey: docKeys.doc(id) });
    },
    onError: (e) => toast.error(errorText(e, "Couldn't move the page to the trash")),
  });
}

export function useRestoreDoc(spaceId: string) {
  const invalidate = useInvalidateDocs();
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["docs-restore", spaceId],
    mutationFn: (id: string) => post<{ restored: number }>(`/docs/${id}/restore`),
    onSuccess: (_r, id) => {
      invalidate(spaceId);
      void qc.invalidateQueries({ queryKey: docKeys.doc(id) });
      toast.success("Page restored");
    },
    onError: (e) => toast.error(errorText(e, "Couldn't restore the page")),
  });
}

/**
 * Pages in a space with a change still being saved (rename, move, trash, restore),
 * and the parents that are getting a new sub-page ("" = top level).
 */
export function useDocsPending(spaceId: string) {
  const busy = useMutationState({
    filters: { status: "pending", predicate: (m) => ["docs-rename", "docs-move", "docs-trash", "docs-restore"].includes(String(m.options.mutationKey?.[0])) && m.options.mutationKey?.[1] === spaceId },
    select: (m) => {
      const v = m.state.variables as string | { id: string } | undefined;
      return typeof v === "string" ? v : v?.id;
    },
  });
  const creating = useMutationState({
    filters: { status: "pending", mutationKey: ["docs-create", spaceId] },
    select: (m) => (m.state.variables as { parent_id?: string | null } | undefined)?.parent_id ?? "",
  });
  return useMemo(() => ({ docs: new Set(busy.filter(Boolean) as string[]), creating: new Set(creating) }), [busy, creating]);
}

/** Ask for a live-editing token; errors carry the HTTP status so the transport can stop on 403/404. */
export async function fetchLiveToken(docId: string) {
  return post<{ token: string | null; expiresAt?: string; supabaseUrl?: string; publishableKey?: string; reason?: string }>(`/docs/${docId}/live-token`);
}

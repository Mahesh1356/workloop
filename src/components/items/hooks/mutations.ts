"use client";

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { errorText } from "@/lib/client/action-toast";
import { toast } from "sonner";
import { ApiClientError, del, get, patch, post, qs } from "@/lib/client/api";
import { signalItem } from "@/components/feedback/celebrate";
import type { Activity, Comment, ItemDetail, ItemRow, Notification } from "../types";
import type { NotificationsPage } from "@/lib/client/types";
import { itemKeys } from "./queries";

export function useTrashItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: { id: string; projectKey: string }) => del<{ item: { id: string } }>(`/items/${id}`),
    onMutate: ({ id }) => signalItem(id, "deleted"),
    onError: (_e, { id }) => signalItem(id, "restored"),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: itemKeys.project(v.projectKey) });
      qc.invalidateQueries({ queryKey: itemKeys.myWork });
      qc.invalidateQueries({ queryKey: ["planning"] });
    },
  });
}

export function useRestoreItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: { id: string; projectKey: string }) => post<{ item: ItemRow }>(`/items/${id}/restore`),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: itemKeys.project(v.projectKey) });
      qc.invalidateQueries({ queryKey: itemKeys.myWork });
      qc.invalidateQueries({ queryKey: ["planning"] });
    },
  });
}

/* ------------------------------------------------------------------ comments, links, watching */

export function useDetailInvalidate() {
  const qc = useQueryClient();
  return (projectKey: string, number: number) => qc.invalidateQueries({ queryKey: itemKeys.detail(projectKey, number) });
}

export function useCommentMutations(projectKey: string, number: number, itemId: string) {
  const qc = useQueryClient();
  const refresh = useDetailInvalidate();
  const dkey = itemKeys.detail(projectKey, number);
  const add = useMutation({
    mutationFn: ({ body, parentId }: { body: Comment["body"]; parentId?: string }) =>
      post<{ comment: Comment }>(`/items/${itemId}/comments`, parentId ? { body, parent_id: parentId } : { body }),
    onSuccess: ({ comment }) => {
      qc.setQueryData<ItemDetail>(dkey, (old) => (old ? { ...old, comments: [...old.comments, comment] } : old));
      refresh(projectKey, number);
    },
    onError: (e) => toast.error(errorText(e, "Couldn't add comment")),
  });
  const edit = useMutation({
    mutationFn: ({ id, body, version }: { id: string; body: Comment["body"]; version: number }) =>
      patch<{ comment: Omit<Comment, "author"> }>(`/comments/${id}`, { body, version }),
    onSuccess: ({ comment }) => {
      qc.setQueryData<ItemDetail>(dkey, (old) => (old ? { ...old, comments: old.comments.map((c) => (c.id === comment.id ? { ...c, ...comment } : c)) } : old));
    },
    onError: (e) => {
      toast.error(
        e instanceof ApiClientError && e.code === "version_conflict"
          ? "This comment changed elsewhere. Reloaded the latest."
          : errorText(e, "Couldn't save comment"),
      );
      refresh(projectKey, number);
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`/comments/${id}`),
    onMutate: (id) => {
      qc.setQueryData<ItemDetail>(dkey, (old) => (old ? { ...old, comments: old.comments.filter((c) => c.id !== id) } : old));
    },
    onSuccess: () => toast.success("Comment deleted"),
    onError: (e) => {
      toast.error(errorText(e, "Couldn't delete comment"));
      refresh(projectKey, number);
    },
  });
  return { add, edit, remove };
}

export function useLinkMutations(projectKey: string, number: number, itemId: string) {
  const refresh = useDetailInvalidate();
  const add = useMutation({
    mutationFn: (body: { kind: string; target_id?: string; target_key?: string }) => post(`/items/${itemId}/links`, body),
    onSuccess: () => {
      toast.success("Link added");
      return refresh(projectKey, number);
    },
    onError: (e) => toast.error(errorText(e, "Couldn't add link")),
  });
  const remove = useMutation({
    mutationFn: (linkId: string) => del(`/items/${itemId}/links${qs({ link_id: linkId })}`),
    onSuccess: () => {
      toast.success("Link removed");
      return refresh(projectKey, number);
    },
    onError: (e) => toast.error(errorText(e, "Couldn't remove link")),
  });
  return { add, remove };
}

export function useWatch(projectKey: string, number: number, itemId: string) {
  const qc = useQueryClient();
  const dkey = itemKeys.detail(projectKey, number);
  return useMutation({
    mutationFn: (watch: boolean) => (watch ? post(`/items/${itemId}/watch`) : del(`/items/${itemId}/watch`)),
    onMutate: (watch) => qc.setQueryData<ItemDetail>(dkey, (old) => (old ? { ...old, watching: watch } : old)),
    onSettled: () => qc.invalidateQueries({ queryKey: dkey }),
    onSuccess: (_r, watch) => toast.success(watch ? "You're watching this ticket" : "Stopped watching", { id: `watch-${itemId}` }),
    onError: (e) => toast.error(errorText(e, "Couldn't change watching")),
  });
}

export function useOlderActivity(itemId: string | undefined) {
  return useMutation({
    mutationFn: (before: string) => get<{ activity: Activity[]; has_more: boolean }>(`/items/${itemId}/activity${qs({ before, limit: 50 })}`),
  });
}

/* ------------------------------------------------------------------ my work, notifications, views */

export function useMyWork() {
  return useQuery({ queryKey: itemKeys.myWork, queryFn: ({ signal }) => get<{ items: ItemRow[] }>("/my-work", signal), refetchInterval: 60_000 });
}

export type MyWorkSprint = { id: string; name: string; state: string; end_at: string | null; project_id: string };

/**
 * My work lists: tickets assigned to me, reported by me or watched, open only or with ones
 * finished in the last 7 or 30 days. Under the My work key, so ticket edits update them too.
 */
export function useMyWorkList(scope: "assigned" | "reported" | "watching", doneDays: 0 | 7 | 30) {
  const plain = scope === "assigned" && doneDays === 0;
  return useQuery({
    queryKey: plain ? itemKeys.myWork : [...itemKeys.myWork, scope, doneDays],
    queryFn: ({ signal }) => get<{ items: ItemRow[]; sprints?: MyWorkSprint[] }>(`/my-work${plain ? "" : qs({ scope, done_days: String(doneDays) })}`, signal),
    refetchInterval: 60_000,
    placeholderData: keepPreviousData,
  });
}

export function useNotifications(unreadOnly = false) {
  return useInfiniteQuery({
    queryKey: [...itemKeys.notifications, unreadOnly],
    queryFn: ({ pageParam, signal }) =>
      get<NotificationsPage<Notification>>(`/notifications${qs({ before: pageParam, unread: unreadOnly ? "1" : undefined })}`, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.has_more ? last.notifications[last.notifications.length - 1]?.created_at : undefined),
    refetchInterval: 60_000,
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { ids?: string[]; all?: boolean; unread?: boolean }) => post<{ updated: number }>("/notifications/read", body),
    onMutate: (body) => {
      const now = new Date().toISOString();
      qc.setQueriesData({ queryKey: itemKeys.notifications }, (old: unknown) => {
        const o = old as { pages: NotificationsPage<Notification>[] } | undefined;
        if (!o?.pages) return old;
        return {
          ...o,
          pages: o.pages.map((pg) => ({
            ...pg,
            notifications: pg.notifications.map((n) => (body.all || body.ids?.includes(n.id) ? { ...n, read_at: body.unread ? null : now } : n)),
          })),
        };
      });
    },
    onError: (e) => toast.error(errorText(e, "Couldn't update notifications")),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: itemKeys.notifications });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
  });
}

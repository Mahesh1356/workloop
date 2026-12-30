"use client";

/**
 * Ticket data hooks shared by every ticket screen (list, board, backlog, sheet).
 *
 * Stable exports for other features:
 *   useProjectMeta(key)          statuses, types, labels, sprints, milestones, custom fields, my role
 *   useItems(key, filters)       ticket rows for a project (filters map to GET /projects/:key/items params)
 *   useItem(key, number)         full ticket (sheet / page)
 *   useUpdateItem()              versioned PATCH with optimistic cache update and conflict handling
 *   useCreateItem(), useBulkUpdate(key), useTrashItem(), useRestoreItem()
 *   itemKeys                     query keys; invalidate ["items", key] after writes elsewhere
 */
import { keepPreviousData, useInfiniteQuery, useMutation, useMutationState, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { errorText } from "@/lib/client/action-toast";
import { toast } from "sonner";
import { ApiClientError, del, get, patch, post, put, qs } from "@/lib/client/api";
import { askConflict } from "./conflict";
import { fxForUpdate, signalItem } from "@/components/feedback/celebrate";
import type { Activity, Comment, ItemDetail, ItemFilters, ItemPatch, ItemRow, Notification, ProjectMeta, SavedView } from "./types";
import type { ItemListResponse, NotificationsPage, VersionConflictCurrent } from "@/lib/client/types";

export const itemKeys = {
  project: (key: string) => ["items", key] as const,
  list: (key: string, filters: ItemFilters = {}) => ["items", key, "list", filters] as const,
  detail: (key: string, number: number) => ["items", key, "detail", number] as const,
  meta: (key: string) => ["project-meta", key] as const,
  views: (key: string) => ["saved-views", key] as const,
  myWork: ["my-work"] as const,
  notifications: ["notifications"] as const,
};

export function filtersToQuery(f: ItemFilters): string {
  return qs({
    status: f.status,
    assignee: f.assignee,
    label: f.label,
    priority: f.priority,
    type: f.type,
    sprint: f.sprint,
    milestone: f.milestone,
    form: f.form,
    parent: f.parent,
    due_before: f.due_before,
    due_after: f.due_after,
    q: f.q?.trim() || undefined,
    wql: f.wql?.trim() || undefined,
    include_done: f.include_done === false ? "0" : undefined,
    sort: f.sort && f.sort !== "rank" ? f.sort : undefined,
    dir: f.dir,
    limit: f.limit,
    offset: f.offset,
  });
}

export function useProjectMeta(key: string | undefined) {
  return useQuery({
    queryKey: itemKeys.meta(key ?? ""),
    queryFn: ({ signal }) => get<ProjectMeta>(`/projects/${key}/items/meta`, signal),
    enabled: !!key,
    staleTime: 60_000,
  });
}

/** Ticket rows for a project. The server answers 304 when nothing changed, so polling is cheap. */
export function useItems(key: string | undefined, filters: ItemFilters = {}, opts: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: itemKeys.list(key ?? "", filters),
    queryFn: ({ signal }) => get<ItemListResponse<ItemRow>>(`/projects/${key}/items${filtersToQuery(filters)}`, signal),
    enabled: !!key && opts.enabled !== false,
    refetchInterval: 30_000,
    placeholderData: (prev) => prev,
  });
}

export function useItem(key: string | undefined, number: number | undefined) {
  return useQuery({
    queryKey: itemKeys.detail(key ?? "", number ?? 0),
    queryFn: ({ signal }) => get<ItemDetail>(`/projects/${key}/items/${number}`, signal),
    enabled: !!key && !!number,
    refetchInterval: 30_000,
  });
}

/* ------------------------------------------------------------------ cache helpers */

type AnyCache = { items?: ItemRow[]; item?: ItemRow; subtasks?: ItemRow[] } & Record<string, unknown>;
/** Cached query data of unknown shape, read as the ticket-bearing shapes above. */
const asCache = (old: unknown): AnyCache | undefined => (old && typeof old === "object" ? (old as AnyCache) : undefined);

/** Merge fields into every cached copy of one ticket (lists, boards, sheet, my work). */
export function patchItemInCaches(qc: QueryClient, id: string, fields: Partial<ItemRow>) {
  const apply = (old: unknown) => {
    const o = asCache(old);
    if (!o) return old;
    let changed = false;
    const next: AnyCache = { ...o };
    if (Array.isArray(o.items)) {
      next.items = o.items.map((r) => (r.id === id ? ((changed = true), { ...r, ...fields }) : r));
    }
    if (o.item && o.item.id === id) {
      next.item = { ...o.item, ...fields };
      changed = true;
    }
    if (Array.isArray(o.subtasks)) {
      next.subtasks = o.subtasks.map((r) => (r.id === id ? ((changed = true), { ...r, ...fields }) : r));
    }
    return changed ? next : old;
  };
  qc.setQueriesData({ queryKey: ["items"] }, apply);
  qc.setQueriesData({ queryKey: itemKeys.myWork }, apply);
}

/** Highest version of a ticket found in any cache (so queued edits send the version the previous edit produced). */
function latestVersion(qc: QueryClient, id: string, fallback: number) {
  let v = fallback;
  const look = (d: unknown) => {
    const o = asCache(d);
    if (!o) return;
    for (const r of [...(o.items ?? []), ...(o.subtasks ?? []), ...(o.item ? [o.item] : [])]) if (r?.id === id && r.version > v) v = r.version;
  };
  for (const [, d] of qc.getQueriesData({ queryKey: ["items"] })) look(d);
  for (const [, d] of qc.getQueriesData({ queryKey: itemKeys.myWork })) look(d);
  return v;
}

function snapshot(qc: QueryClient) {
  return [...qc.getQueriesData({ queryKey: ["items"] }), ...qc.getQueriesData({ queryKey: itemKeys.myWork })];
}
function restore(qc: QueryClient, snap: ReturnType<typeof snapshot>) {
  for (const [k, v] of snap) qc.setQueryData(k, v);
}

/** JSON with sorted keys (Postgres jsonb reorders keys). */
function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (v && typeof v === "object") {
    const entries = Object.entries(v).filter(([, val]) => val !== undefined).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, val]) => `${JSON.stringify(k)}:${stableStringify(val)}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

function sameValue(a: unknown, b: unknown) {
  if (Array.isArray(a) || Array.isArray(b)) {
    const x = [...(Array.isArray(a) ? a : [])].map(String).sort();
    const y = [...(Array.isArray(b) ? b : [])].map(String).sort();
    return x.length === y.length && x.every((v, i) => v === y[i]);
  }
  if (a && b && typeof a === "object") return stableStringify(a) === stableStringify(b);
  return (a ?? null) === (b ?? null);
}

/* ------------------------------------------------------------------ update */

export type UpdateItemInput = {
  /** The ticket as the person saw it (needs id, version and the old values of the fields being changed). */
  item: Pick<ItemRow, "id" | "version" | "project_key"> & Partial<ItemRow> & { description?: unknown };
  patch: ItemPatch;
  /** Skip the success toast/quiet mode is default; set to show "Saved". */
  silent?: boolean;
  /** Error toast prefix (default "Couldn't save"), e.g. for the description autosave. */
  errorLabel?: string;
};

/**
 * Versioned update. Applies the change to every cached copy at once; on a
 * version conflict it merges silently when other fields changed, and asks
 * "keep mine / keep theirs" when the same field changed.
 */
export function useUpdateItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ITEM_UPDATE_KEY,
    // One ticket edit at a time across the app, so quick successive edits never conflict with each other.
    scope: { id: "workloop-item-update" },
    mutationFn: async ({ item, patch: p }: UpdateItemInput) => {
      const send = (version: number) => patch<{ item: ItemRow }>(`/items/${item.id}`, { ...p, version });
      try {
        return await send(latestVersion(qc, item.id, item.version));
      } catch (e) {
        if (!(e instanceof ApiClientError) || e.code !== "version_conflict") throw e;
        const current = (e.details as { current?: VersionConflictCurrent } | undefined)?.current;
        if (!current) throw e;
        const cur: Record<string, unknown> = {
          ...current,
          label_ids: Array.isArray(current.labels) ? current.labels.map((l) => l.label_id) : undefined,
        };
        const base: Record<string, unknown> = { ...item };
        const patchFields: Record<string, unknown> = { ...p };
        const fields = Object.keys(p).filter((f) => f !== "custom_fields");
        // Same field changed by someone else (and to something other than what I want)?
        const clashes = fields.filter((f) => f in base && cur[f] !== undefined && !sameValue(cur[f], base[f]) && !sameValue(cur[f], patchFields[f]));
        if (clashes.length) {
          const choice = await askConflict(clashes, String(cur.title ?? item.key ?? "this ticket"));
          if (choice === "theirs") {
            const theirs: ItemPatch = Object.fromEntries(clashes.map((f) => [f, cur[f]]));
            const rest = Object.fromEntries(Object.entries(p).filter(([f]) => !clashes.includes(f)));
            if (Object.keys(rest).length === 0) {
              const { description: _theirsDesc, custom_fields: _theirsCustom, ...theirsRow } = theirs;
              void _theirsDesc; void _theirsCustom;
              patchItemInCaches(qc, item.id, { ...theirsRow, version: Number(cur.version) });
              return { item: { ...item, ...theirsRow, version: Number(cur.version) } as ItemRow };
            }
            return await patch<{ item: ItemRow }>(`/items/${item.id}`, { ...rest, version: Number(cur.version) });
          }
        }
        return await send(Number(cur.version));
      }
    },
    onMutate: async ({ item, patch: p }) => {
      await qc.cancelQueries({ queryKey: ["items", item.project_key] });
      const snap = snapshot(qc);
      const meta = qc.getQueryData<ProjectMeta>(itemKeys.meta(item.project_key));
      const { custom_fields: _custom, ...patchRow } = p;
      void _custom;
      const optimistic: Partial<ItemRow> = { ...patchRow };
      if (p.status_id && meta) {
        const st = meta.statuses.find((s) => s.id === p.status_id);
        if (st) optimistic.status_category = st.category;
      }
      patchItemInCaches(qc, item.id, optimistic);
      return { snap };
    },
    onError: (e, { item, errorLabel }, ctx) => {
      if (ctx?.snap) restore(qc, ctx.snap);
      toast.error(errorText(e, errorLabel ?? "Couldn't save"));
      qc.invalidateQueries({ queryKey: ["items", item.project_key] });
    },
    onSuccess: (res, { item, patch: p, silent }) => {
      if (res?.item) {
        const { description: _freshDesc, ...freshRest } = res.item;
        void _freshDesc;
        patchItemInCaches(qc, item.id, "description" in p ? res.item : freshRest);
      }
      if (silent === false) toast.success("Saved");
      else if (p.status_id && Object.keys(p).length === 1) {
        // A status change is a main action: confirm it (one toast per ticket, updated in place).
        const st = qc.getQueryData<ProjectMeta>(itemKeys.meta(item.project_key))?.statuses.find((s) => s.id === p.status_id);
        if (st) toast.success(`Status changed to ${st.name}`, { id: `item-status-${item.id}` });
      }
      if (!("description" in p && Object.keys(p).length === 1)) {
        const st = p.status_id ? qc.getQueryData<ProjectMeta>(itemKeys.meta(item.project_key))?.statuses.find((s) => s.id === p.status_id) : undefined;
        signalItem(item.id, fxForUpdate(p, { doneNow: st?.category === "done", wasDone: item.status_category === "done" }));
      }
      if ("custom_fields" in p || "parent_id" in p || "status_id" in p) {
        // roll-ups and custom values live elsewhere: refresh the open ticket(s)
        qc.invalidateQueries({ queryKey: ["items", item.project_key, "detail"] });
      }
      // Board, backlog, sprints and milestones show the same tickets.
      if (!("description" in p && Object.keys(p).length === 1)) qc.invalidateQueries({ queryKey: ["planning"] });
    },
  });
}

const ITEM_UPDATE_KEY = ["item-update"] as const;
const BULK_KEY = ["item-bulk"] as const;

/**
 * Tickets with a change still being saved, and which fields: lets lists, boards and
 * the ticket sheet show a small spinner on the row/field until the server confirms.
 */
export function usePendingItemFields(): Map<string, Set<string>> {
  const updates = useMutationState({
    filters: { mutationKey: ITEM_UPDATE_KEY, status: "pending" },
    select: (m) => m.state.variables as UpdateItemInput | undefined,
  });
  const bulks = useMutationState({
    filters: { mutationKey: BULK_KEY, status: "pending" },
    select: (m) => m.state.variables as BulkInput | undefined,
  });
  return useMemo(() => {
    const map = new Map<string, Set<string>>();
    const add = (id: string, fields: string[]) => {
      const set = map.get(id) ?? new Set<string>();
      for (const f of fields) set.add(f);
      map.set(id, set);
    };
    for (const v of updates) if (v?.item) add(v.item.id, Object.keys(v.patch ?? {}));
    for (const b of bulks) {
      if (!b) continue;
      const fields = [...Object.keys(b.set ?? {}), ...(b.labels_add || b.labels_remove ? ["label_ids"] : []), ...(b.trash ? ["trash"] : [])];
      for (const id of b.ids) add(id, fields);
    }
    return map;
  }, [updates, bulks]);
}

/** Fields of one ticket that are still saving (empty set when nothing is). */
export function usePendingItem(id: string | undefined): Set<string> {
  const map = usePendingItemFields();
  return (id && map.get(id)) || EMPTY_SET;
}
const EMPTY_SET: Set<string> = new Set();

/* ------------------------------------------------------------------ create / bulk / trash */

export type CreateItemInput = ItemPatch & { title: string };

export function useCreateItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ projectKey, ...body }: CreateItemInput & { projectKey: string }) => post<{ item: ItemRow }>(`/projects/${projectKey}/items`, body),
    onSuccess: (r, v) => {
      signalItem(r?.item?.id, "created");
      qc.invalidateQueries({ queryKey: itemKeys.project(v.projectKey) });
      qc.invalidateQueries({ queryKey: itemKeys.myWork });
      qc.invalidateQueries({ queryKey: ["planning"] });
    },
  });
}

export type BulkInput = {
  ids: string[];
  set?: Partial<Pick<ItemRow, "status_id" | "assignee_id" | "priority" | "sprint_id" | "milestone_id" | "type_id" | "story_points" | "due_date">>;
  labels_add?: string[];
  labels_remove?: string[];
  trash?: boolean;
};

export function useBulkUpdate(key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: BULK_KEY,
    mutationFn: (body: BulkInput) => post<{ updated: number }>(`/items/bulk`, body),
    onMutate: async (body) => {
      await qc.cancelQueries({ queryKey: itemKeys.project(key) });
      const snap = snapshot(qc);
      if (body.trash) {
        qc.setQueriesData({ queryKey: itemKeys.project(key) }, (old: unknown) => {
          const o = asCache(old);
          if (!o?.items) return old;
          return { ...o, items: o.items.filter((r) => !body.ids.includes(r.id)), total: Math.max(0, Number(o.total ?? 0) - body.ids.length) };
        });
      } else if (body.set) {
        const meta = qc.getQueryData<ProjectMeta>(itemKeys.meta(key));
        const extra: Partial<ItemRow> = {};
        if (body.set.status_id && meta) {
          const st = meta.statuses.find((s) => s.id === body.set!.status_id);
          if (st) extra.status_category = st.category;
        }
        for (const id of body.ids) patchItemInCaches(qc, id, { ...body.set, ...extra });
      }
      return { snap };
    },
    onError: (e, _b, ctx) => {
      if (ctx?.snap) restore(qc, ctx.snap);
      toast.error(errorText(e, "Bulk edit failed"));
    },
    onSuccess: (_r, body) => {
      if (!body.set?.status_id) return;
      const done = qc.getQueryData<ProjectMeta>(itemKeys.meta(key))?.statuses.find((s) => s.id === body.set!.status_id)?.category === "done";
      for (const id of body.ids.slice(0, 20)) signalItem(id, done ? "done" : "moved");
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: itemKeys.project(key) });
      qc.invalidateQueries({ queryKey: itemKeys.myWork });
      qc.invalidateQueries({ queryKey: ["planning"] });
    },
  });
}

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

function useDetailInvalidate() {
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
      toast.error(e instanceof ApiClientError && e.code === "version_conflict" ? "This comment changed elsewhere. Reloaded the latest." : errorText(e, "Couldn't save comment"));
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
    queryFn: ({ signal }) =>
      get<{ items: ItemRow[]; sprints?: MyWorkSprint[] }>(`/my-work${plain ? "" : qs({ scope, done_days: String(doneDays) })}`, signal),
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

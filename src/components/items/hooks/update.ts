"use client";

import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { errorText } from "@/lib/client/action-toast";
import { toast } from "sonner";
import { ApiClientError, patch, post } from "@/lib/client/api";
import { askConflict } from "../conflict";
import { fxForUpdate, signalItem } from "@/components/feedback/celebrate";
import type { ItemPatch, ItemRow, ProjectMeta } from "../types";
import { asCache, itemKeys, latestVersion, patchItemInCaches, restore, sameValue, snapshot } from "./queries";
import type { VersionConflictCurrent } from "@/lib/client/types";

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
          component_ids: Array.isArray(current.components) ? current.components.map((c) => c.component_id) : undefined,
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
              void _theirsDesc;
              void _theirsCustom;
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

export const ITEM_UPDATE_KEY = ["item-update"] as const;
export const BULK_KEY = ["item-bulk"] as const;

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
export const EMPTY_SET: Set<string> = new Set();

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

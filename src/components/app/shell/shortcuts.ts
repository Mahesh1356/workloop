"use client";

import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, get, put } from "@/lib/client/api";

export type ShortcutKind = "project" | "space" | "form" | "board";
type Mark = { kind: ShortcutKind; id: string; at: string };
export type Shortcuts = { starred: Mark[]; recent: Mark[] };

export const shortcutsKey = ["me", "shortcuts"] as const;

/** My starred and recently opened projects, doc spaces and forms. */
export function useShortcuts() {
  return useQuery({
    queryKey: shortcutsKey,
    queryFn: ({ signal }) => get<Shortcuts>("/me/shortcuts", signal),
    staleTime: 60_000,
  });
}

export function useToggleStar() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { kind: ShortcutKind; id: string; starred: boolean }) => put("/me/shortcuts", v),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: shortcutsKey });
      const before = qc.getQueryData<Shortcuts>(shortcutsKey);
      qc.setQueryData<Shortcuts>(shortcutsKey, (s) => {
        const base = s ?? { starred: [], recent: [] };
        const rest = base.starred.filter((m) => !(m.kind === v.kind && m.id === v.id));
        return { ...base, starred: v.starred ? [...rest, { kind: v.kind, id: v.id, at: new Date().toISOString() }] : rest };
      });
      return { before };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(shortcutsKey, ctx?.before),
    meta: { toast: { error: "Couldn't change the star" } },
  });
}

/** Which project, doc space or form a page belongs to. */
export function targetOf(pathname: string, projectIdByKey: (key: string) => string | undefined): { kind: ShortcutKind; id: string } | null {
  const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
  const p = /^\/p\/([A-Za-z][A-Za-z0-9]{1,5})(?:\/|$)/.exec(pathname);
  if (p) {
    const id = projectIdByKey(p[1].toUpperCase());
    return id ? { kind: "project", id } : null;
  }
  const d = new RegExp(`^/docs/(${uuid})(?:/|$)`, "i").exec(pathname);
  if (d) return { kind: "space", id: d[1].toLowerCase() };
  const f = new RegExp(`^/forms/(${uuid})(?:/|$)`, "i").exec(pathname);
  if (f) return { kind: "form", id: f[1].toLowerCase() };
  const b = new RegExp(`^/boards/(${uuid})(?:/|$)`, "i").exec(pathname);
  if (b) return { kind: "board", id: b[1].toLowerCase() };
  return null;
}

/** Remember the project, doc space or form being looked at, once each time it changes. */
export function useTrackRecent(target: { kind: ShortcutKind; id: string } | null) {
  const qc = useQueryClient();
  const last = useRef<string | null>(null);
  const k = target ? `${target.kind}:${target.id}` : null;
  useEffect(() => {
    if (!target || !k || last.current === k) return;
    last.current = k;
    qc.setQueryData<Shortcuts>(shortcutsKey, (s) =>
      s ? { ...s, recent: [{ ...target, at: new Date().toISOString() }, ...s.recent.filter((m) => !(m.kind === target.kind && m.id === target.id))] } : s,
    );
    // Refetch afterwards: a first load that started earlier would otherwise hide this visit.
    api("/me/recent", { method: "POST", body: target, quiet: true }).then(() => qc.invalidateQueries({ queryKey: shortcutsKey }), () => {});
    // target is described by k
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k, qc]);
}

/**
 * Order a sidebar list: starred first (in the order they were starred), then recently opened
 * (latest first), then the rest as they came.
 */
export function orderByShortcuts<T>(
  items: T[],
  kind: ShortcutKind,
  idOf: (x: T) => string,
  s: Shortcuts | undefined,
  /** Given: starred first, then the rest A–Z by this name (recently opened is ignored). */
  nameOf?: (x: T) => string,
): { list: T[]; starred: Set<string> } {
  const starredIds = (s?.starred ?? []).filter((m) => m.kind === kind).map((m) => m.id);
  const recentIds = nameOf ? [] : (s?.recent ?? []).filter((m) => m.kind === kind).map((m) => m.id);
  const starred = new Set(starredIds);
  const rank = new Map<string, number>();
  starredIds.forEach((id, i) => rank.set(id, i));
  recentIds.forEach((id, i) => { if (!rank.has(id)) rank.set(id, 10_000 + i); });
  const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
  const list = items
    .map((x, i) => ({ x, i, r: rank.get(idOf(x)) ?? 100_000 }))
    .sort((a, b) => a.r - b.r || (nameOf && a.r === 100_000 ? collator.compare(nameOf(a.x), nameOf(b.x)) : 0) || a.i - b.i)
    .map((e) => e.x);
  return { list, starred };
}

/**
 * Split a page's list into Starred, Recently opened (up to `recentMax`) and the rest, with no
 * item in two groups. The rest keeps its original order.
 */
export function groupByShortcuts<T>(items: T[], kind: ShortcutKind, idOf: (x: T) => string, s: Shortcuts | undefined, recentMax = 6) {
  const byId = new Map(items.map((x) => [idOf(x), x]));
  const starredIds = (s?.starred ?? []).filter((m) => m.kind === kind && byId.has(m.id)).map((m) => m.id);
  const starredSet = new Set(starredIds);
  const recentIds = (s?.recent ?? [])
    .filter((m) => m.kind === kind && byId.has(m.id) && !starredSet.has(m.id))
    .slice(0, recentMax)
    .map((m) => m.id);
  const taken = new Set([...starredIds, ...recentIds]);
  return {
    starred: starredIds.map((id) => byId.get(id)!),
    recent: recentIds.map((id) => byId.get(id)!),
    rest: items.filter((x) => !taken.has(idOf(x))),
    isStarred: (id: string) => starredSet.has(id),
  };
}

export { hueColor } from "@/lib/shared/item-color";

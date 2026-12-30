"use client";

import { useSyncExternalStore } from "react";
import { CalendarClock } from "lucide-react";
import { StatusIcon } from "@/components/common/item-meta";
import { UserAvatar } from "@/components/common/user-avatar";
import type { ItemRow, ProjectMeta } from "../types";
import { NO_DATES, span } from "./model";
import type { Group, TimelineGroup } from "./model";

export function buildGroups(items: ItemRow[], groupBy: TimelineGroup, meta: ProjectMeta | undefined, people: Map<string, { display_name: string; avatar_path: string | null; email: string; user_id: string }>): Group[] {
  const epicTypes = new Set((meta?.types ?? []).filter((t) => t.level === "epic").map((t) => t.id));
  const byId = new Map(items.map((i) => [i.id, i]));
  const isEpic = (i: ItemRow) => epicTypes.has(i.type_id);
  const dated = (i: ItemRow) => !!span(i);
  const groups: Group[] = [];

  if (groupBy === "epic") {
    const epics = items.filter(isEpic);
    const epicOf = (i: ItemRow): string | null => {
      let p = i.parent_id ? byId.get(i.parent_id) : undefined;
      for (let n = 0; p && n < 4; n++) {
        if (isEpic(p)) return p.id;
        p = p.parent_id ? byId.get(p.parent_id) : undefined;
      }
      return null;
    };
    const kids = new Map<string, ItemRow[]>();
    const loose: ItemRow[] = [];
    for (const i of items) {
      if (isEpic(i) || !dated(i)) continue;
      const e = epicOf(i);
      if (e) kids.set(e, [...(kids.get(e) ?? []), i]);
      else loose.push(i);
    }
    for (const e of epics) groups.push({ id: e.id, label: e.title, epic: e, items: kids.get(e.id) ?? [] });
    if (loose.length) groups.push({ id: "__noepic", label: "No epic", items: loose, muted: true });
  } else {
    const list = items.filter(dated);
    if (groupBy === "none") groups.push({ id: "__all", label: "All tickets", items: list });
    else if (groupBy === "assignee") {
      const ids = [...new Set(list.map((i) => i.assignee_id ?? ""))];
      ids.sort((a, b) => (a ? (b ? (people.get(a)?.display_name ?? "").localeCompare(people.get(b)?.display_name ?? "") : -1) : 1));
      for (const id of ids) {
        const p = id ? people.get(id) : undefined;
        groups.push({
          id: `a:${id || "none"}`,
          label: id ? (p?.display_name ?? "Former member") : "Unassigned",
          icon: p ? <UserAvatar user={p} size="xs" /> : undefined,
          items: list.filter((i) => (i.assignee_id ?? "") === id),
          muted: !id,
        });
      }
    } else if (groupBy === "status") {
      for (const st of meta?.statuses ?? []) {
        const its = list.filter((i) => i.status_id === st.id);
        if (its.length) groups.push({ id: `s:${st.id}`, label: st.name, icon: <StatusIcon category={st.category} color={st.color} />, items: its });
      }
    } else if (groupBy === "sprint") {
      for (const sp of meta?.sprints ?? []) {
        const its = list.filter((i) => i.sprint_id === sp.id);
        if (its.length) groups.push({ id: `sp:${sp.id}`, label: sp.name, items: its });
      }
      const none = list.filter((i) => !i.sprint_id || !meta?.sprints.some((s) => s.id === i.sprint_id));
      if (none.length) groups.push({ id: "sp:none", label: "No sprint", items: none, muted: true });
    }
  }
  for (const g of groups) g.items.sort((a, b) => (span(a)![0] - span(b)![0]) || a.number - b.number);
  const undated = items.filter((i) => !dated(i) && !(groupBy === "epic" && isEpic(i)));
  if (undated.length) groups.push({ id: NO_DATES, label: "No dates", icon: <CalendarClock className="size-4 text-muted-foreground" />, items: undated.sort((a, b) => a.number - b.number), muted: true });
  return groups;
}

/* ------------------------------------------------------------------ */
/* View                                                                */
/* ------------------------------------------------------------------ */

export const ROW_H = 36;
export const HEAD_H = 72;

export function usePhone() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(max-width: 639px)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia("(max-width: 639px)").matches,
    () => false,
  );
}

export type Drag = { id: string; mode: "move" | "start" | "end" | "new"; x0: number; s0: number; e0: number; s: number; e: number; moved: boolean };


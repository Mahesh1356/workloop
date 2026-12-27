"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { progressColor } from "@/lib/shared/progress-tone";
import { CalendarClock, ChevronDown, ChevronRight, Columns3, Flag, GanttChart, Layers, Palette, SearchX } from "lucide-react";
import { ItemKey } from "@/components/common/chips";
import { PriorityIcon, StatusIcon, TypeIcon } from "@/components/common/item-meta";
import { UserAvatar, personColor } from "@/components/common/user-avatar";
import { Button } from "@/components/ui/button";
import { TimelineBarsSkeleton } from "@/components/app/skeletons";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { usePeople } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";
import { FiltersBar } from "./filters-bar";
import { useItems, useProjectLinks, useProjectMeta, useUpdateItem } from "./hooks";
import { useItemSheet } from "./item-sheet";
import { SavedViewsMenu } from "./saved-views-menu";
import type { ItemFilters, ItemRow, ProjectMeta, SavedView } from "./types";

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

export type TimelineGroup = "epic" | "assignee" | "status" | "sprint" | "none";
export type TimelineZoom = "day" | "week" | "month";
export type TimelineCol = "key" | "assignee" | "status" | "priority" | "dates";

const GROUPS: { id: TimelineGroup; label: string; scrumOnly?: boolean }[] = [
  { id: "epic", label: "Epic" },
  { id: "assignee", label: "Assignee" },
  { id: "status", label: "Status" },
  { id: "sprint", label: "Sprint", scrumOnly: true },
  { id: "none", label: "No grouping" },
];
const COLS: { id: TimelineCol; label: string; width: number }[] = [
  { id: "key", label: "Key", width: 64 },
  { id: "assignee", label: "Assignee", width: 36 },
  { id: "status", label: "Status", width: 116 },
  { id: "priority", label: "Priority", width: 32 },
  { id: "dates", label: "Dates", width: 112 },
];
const DEFAULT_COLS: TimelineCol[] = ["key", "assignee", "status"];
const TITLE_W = 240;
const PHONE_LEFT_W = 124;

type Prefs = {
  filters: ItemFilters;
  groupBy: TimelineGroup;
  zoom: TimelineZoom;
  columns: TimelineCol[];
  deps: boolean;
  sprints: boolean;
  milestones: boolean;
  /** Groups the person opened or closed (against each grouping's default). */
  toggled: string[];
  /** What the bar colour shows. */
  colorBy: ColorBy;
  viewId?: string | null;
};
const DEFAULTS: Prefs = { filters: {}, groupBy: "epic", zoom: "week", columns: DEFAULT_COLS, deps: true, sprints: true, milestones: true, toggled: [], colorBy: "status" };

type ColorBy = "status" | "person" | "priority";
const COLOR_BY: { id: ColorBy; label: string }[] = [
  { id: "status", label: "Status" },
  { id: "person", label: "Person" },
  { id: "priority", label: "Priority" },
];
const STATUS_LEGEND = [
  { label: "To do", color: "var(--tone-blue)" },
  { label: "In progress", color: "var(--status-progress)" },
  { label: "Done", color: "var(--status-done)" },
  { label: "Late", color: "var(--tone-red)" },
];
const PRIORITY_COLOR: Record<string, string> = {
  urgent: "var(--priority-urgent)", high: "var(--priority-high)", medium: "var(--priority-medium)", low: "var(--priority-low)", none: "var(--muted-foreground)",
};

/** Bar colour for a ticket under the chosen "Colour by". Late wins in status mode. */
function barColor(item: ItemRow, by: ColorBy, late: boolean): string {
  if (by === "person") return item.assignee_id ? personColor(item.assignee_id) : "var(--muted-foreground)";
  if (by === "priority") return PRIORITY_COLOR[item.priority] ?? "var(--muted-foreground)";
  if (late) return "var(--tone-red)";
  return item.status_category === "done" ? "var(--status-done)" : item.status_category === "in_progress" ? "var(--status-progress)" : "var(--tone-blue)";
}
const prefsKey = (k: string) => `workloop:timeline:${k}`;
function loadPrefs(k: string): Prefs {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(prefsKey(k)) : null;
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return DEFAULTS;
}

function prefsFromView(v: SavedView, current: Prefs): Prefs {
  const { groupBy, timeline, ...filters } = (v.filters ?? {}) as ItemFilters & { groupBy?: string; timeline?: Partial<Prefs> };
  const ok = new Set(COLS.map((c) => c.id));
  const cols = ((v.columns as string[]) ?? []).filter((c): c is TimelineCol => ok.has(c as TimelineCol));
  return {
    ...current,
    ...(timeline ?? {}),
    filters,
    groupBy: GROUPS.some((g) => g.id === groupBy) ? (groupBy as TimelineGroup) : current.groupBy,
    columns: v.view_type === "timeline" && cols.length ? cols : current.columns,
    toggled: [],
    viewId: v.id,
  };
}

/* ------------------------------------------------------------------ */
/* Dates (whole days, UTC)                                             */
/* ------------------------------------------------------------------ */

const DAY_MS = 86_400_000;
const toDay = (s: string) => Math.floor(Date.parse(`${s.slice(0, 10)}T00:00:00Z`) / DAY_MS);
const fromDay = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
const localToday = () => {
  const d = new Date();
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
};
const dayDate = (n: number) => new Date(n * DAY_MS);
const PX: Record<TimelineZoom, number> = { day: 40, week: 16, month: 5 };
const PAD: Record<TimelineZoom, number> = { day: 10, week: 28, month: 75 };
const MIN_SPAN: Record<TimelineZoom, number> = { day: 45, week: 120, month: 420 };
const NEW_LEN: Record<TimelineZoom, number> = { day: 3, week: 7, month: 14 };
const MONTH = new Intl.DateTimeFormat(undefined, { month: "short", timeZone: "UTC" });
const MONTH_YEAR = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
const SHORT = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "narrow", timeZone: "UTC" });
const fmtRange = (s: number, e: number) => (s === e ? SHORT.format(dayDate(s)) : `${SHORT.format(dayDate(s))} – ${SHORT.format(dayDate(e))}`);

/** The days a ticket covers, or null when it has no dates. */
function span(it: Pick<ItemRow, "start_date" | "due_date">): [number, number] | null {
  const s = it.start_date ? toDay(it.start_date) : null;
  const e = it.due_date ? toDay(it.due_date) : null;
  if (s === null && e === null) return null;
  const a = s ?? e!;
  const b = e ?? s!;
  return a <= b ? [a, b] : [b, a];
}

/* ------------------------------------------------------------------ */
/* Rows                                                                */
/* ------------------------------------------------------------------ */

type Group = { id: string; label: string; icon?: ReactNode; items: ItemRow[]; epic?: ItemRow; muted?: boolean };
type Row =
  | { kind: "group"; group: Group; collapsed: boolean; span: [number, number] | null }
  | { kind: "item"; item: ItemRow; span: [number, number] | null; depth: number };

const NO_DATES = "__nodates";

function buildGroups(items: ItemRow[], groupBy: TimelineGroup, meta: ProjectMeta | undefined, people: Map<string, { display_name: string; avatar_path: string | null; email: string; user_id: string }>): Group[] {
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

const ROW_H = 36;
const HEAD_H = 72;

function usePhone() {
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

type Drag = { id: string; mode: "move" | "start" | "end" | "new"; x0: number; s0: number; e0: number; s: number; e: number; moved: boolean };

/** Project timeline: tickets as bars from start to due date, grouped like the list, with sprints, milestones and dependencies. */
export function TimelineView({ projectKey }: { projectKey: string }) {
  const meta = useProjectMeta(projectKey);
  const m = meta.data;
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs(projectKey));
  useEffect(() => {
    try {
      localStorage.setItem(prefsKey(projectKey), JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
  }, [prefs, projectKey]);
  const set = useCallback(<K extends keyof Prefs>(k: K, v: Prefs[K]) => setPrefs((p) => ({ ...p, [k]: v })), []);
  const setFilters = useCallback((f: ItemFilters) => setPrefs((p) => ({ ...p, filters: f })), []);
  const { filters, groupBy, zoom, columns } = prefs;
  const scrum = m?.project.method !== "kanban";
  const list = useItems(projectKey, { ...filters, limit: 1000 });
  const items = useMemo(() => list.data?.items ?? [], [list.data]);
  const links = useProjectLinks(projectKey, prefs.deps);
  const { data: peopleList } = usePeople();
  const people = useMemo(() => new Map((peopleList ?? []).map((p) => [p.user_id, p])), [peopleList]);
  const canEdit = m?.project.my_role === "admin" || m?.project.my_role === "member";
  const update = useUpdateItem();
  const sheet = useItemSheet();
  const phone = usePhone();
  const [today] = useState(localToday);

  const effectiveGroup: TimelineGroup = groupBy === "sprint" && !scrum ? "epic" : groupBy;
  const groups = useMemo(() => buildGroups(items, effectiveGroup, m, people), [items, effectiveGroup, m, people]);
  const defaultCollapsed = (g: Group) => effectiveGroup === "epic" && g.id !== NO_DATES && g.id !== "__noepic";
  const isCollapsed = (g: Group) => defaultCollapsed(g) !== prefs.toggled.includes(`${effectiveGroup}:${g.id}`);
  const toggle = (g: Group) => {
    const k = `${effectiveGroup}:${g.id}`;
    set("toggled", prefs.toggled.includes(k) ? prefs.toggled.filter((x) => x !== k) : [...prefs.toggled, k]);
  };

  const rows: Row[] = [];
  for (const g of groups) {
    const collapsed = isCollapsed(g);
    const spans = [g.epic ? span(g.epic) : null, ...g.items.map(span)].filter((x): x is [number, number] => !!x);
    const gs: [number, number] | null = g.epic && span(g.epic) ? span(g.epic) : spans.length && g.id !== NO_DATES ? [Math.min(...spans.map((x) => x[0])), Math.max(...spans.map((x) => x[1]))] : null;
    rows.push({ kind: "group", group: g, collapsed, span: gs });
    if (!collapsed) for (const it of g.items) rows.push({ kind: "item", item: it, span: span(it), depth: 1 });
  }

  // Visible date range: everything dated, sprints, milestones and today, with room on both sides.
  const range = useMemo(() => {
    const pts: number[] = [today];
    for (const it of items) {
      const s = span(it);
      if (s) pts.push(s[0], s[1]);
    }
    if (prefs.sprints) for (const s of m?.sprints ?? []) for (const d of [s.start_at, s.end_at]) if (d) pts.push(toDay(d));
    if (prefs.milestones) for (const ms of m?.milestones ?? []) if (ms.target_date) pts.push(toDay(ms.target_date));
    let start = Math.min(...pts) - PAD[zoom];
    let end = Math.max(...pts) + PAD[zoom];
    if (end - start < MIN_SPAN[zoom]) {
      const extra = MIN_SPAN[zoom] - (end - start);
      start -= Math.floor(extra / 3);
      end += Math.ceil((extra * 2) / 3);
    }
    if (zoom !== "day") {
      const d = dayDate(start);
      start = zoom === "month" ? Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / DAY_MS) : start - ((d.getUTCDay() + 6) % 7);
    }
    return { start, end };
  }, [items, m, today, zoom, prefs.sprints, prefs.milestones]);
  const ppd = PX[zoom];
  const days = range.end - range.start + 1;
  const width = days * ppd;
  const xOf = (d: number) => (d - range.start) * ppd;

  const visibleCols = phone ? [] : COLS.filter((c) => columns.includes(c.id));
  const leftW = phone ? PHONE_LEFT_W : TITLE_W + visibleCols.reduce((n, c) => n + c.width, 0);

  // Scroll to today when the view opens or the zoom changes.
  const scroller = useRef<HTMLDivElement>(null);
  const scrollToToday = useCallback(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = Math.max(0, xOf(today) - Math.min(el.clientWidth - leftW, 900) * 0.25);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today, range.start, ppd, leftW]);
  const ready = !!list.data && !!m;
  useLayoutEffect(() => {
    if (ready) scrollToToday();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, zoom]);

  // Dragging bars to change dates, and drawing bars for undated tickets.
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hover, setHover] = useState<{ id: string; day: number } | null>(null);
  const dayAt = (e: { clientX: number }, el: HTMLElement) => range.start + Math.floor((e.clientX - el.getBoundingClientRect().left) / ppd);
  const begin = (e: ReactPointerEvent<HTMLElement>, it: ItemRow, mode: Drag["mode"], s: number, en: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ id: it.id, mode, x0: e.clientX, s0: s, e0: en, s, e: en, moved: false });
  };
  const moveDrag = (e: ReactPointerEvent<HTMLElement>, lane?: HTMLElement | null) => {
    if (!drag) return;
    if (drag.mode === "new" && lane) {
      const d = dayAt(e, lane);
      setDrag({ ...drag, s: Math.min(drag.s0, d), e: Math.max(drag.s0, d), moved: drag.moved || d !== drag.s0 });
      return;
    }
    const delta = Math.round((e.clientX - drag.x0) / ppd);
    const moved = drag.moved || Math.abs(e.clientX - drag.x0) > 3;
    if (drag.mode === "move") setDrag({ ...drag, s: drag.s0 + delta, e: drag.e0 + delta, moved });
    else if (drag.mode === "start") setDrag({ ...drag, s: Math.min(drag.s0 + delta, drag.e0), moved });
    else setDrag({ ...drag, e: Math.max(drag.e0 + delta, drag.s0), moved });
  };
  const endDrag = (it: ItemRow) => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    if (d.mode === "new") {
      const e = d.moved ? d.e : d.s + NEW_LEN[zoom] - 1;
      update.mutate({ item: it, patch: { start_date: fromDay(d.s), due_date: fromDay(e) } });
      return;
    }
    if (!d.moved) {
      sheet.open(it.project_key, it.number);
      return;
    }
    if (d.s !== d.s0 || d.e !== d.e0) update.mutate({ item: it, patch: { start_date: fromDay(d.s), due_date: fromDay(d.e) } });
  };
  const live = (it: ItemRow, s: [number, number] | null): [number, number] | null => (drag && drag.id === it.id ? [drag.s, drag.e] : s);

  const rowIndex = new Map<string, number>();
  rows.forEach((r, i) => rowIndex.set(r.kind === "item" ? r.item.id : r.group.epic?.id ?? r.group.id, i));
  const spanOf = (id: string): [number, number] | null => {
    const r = rows[rowIndex.get(id) ?? -1];
    if (!r) return null;
    return r.kind === "item" ? live(r.item, r.span) : r.span;
  };

  const sprints = prefs.sprints && scrum ? (m?.sprints ?? []).filter((s) => s.start_at && s.end_at) : [];
  const milestones = prefs.milestones ? (m?.milestones ?? []).filter((x) => x.target_date) : [];
  const bodyH = rows.length * ROW_H;
  const empty = ready && items.length === 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b px-3 py-2.5 md:px-6">
        <FiltersBar
          meta={m}
          filters={filters}
          onChange={setFilters}
          groupBy="none"
          onGroupBy={() => {}}
          columns={[]}
          onColumns={() => {}}
          scrum={scrum}
          display={<DisplayMenu prefs={prefs} set={set} scrum={scrum} />}
          right={
            <>
              <ToggleGroup type="single" size="sm" variant="outline" value={zoom} onValueChange={(v) => v && set("zoom", v as TimelineZoom)} aria-label="Zoom">
                <ToggleGroupItem value="day" className="px-2.5 text-xs">Days</ToggleGroupItem>
                <ToggleGroupItem value="week" className="px-2.5 text-xs">Weeks</ToggleGroupItem>
                <ToggleGroupItem value="month" className="px-2.5 text-xs">Months</ToggleGroupItem>
              </ToggleGroup>
              <Button variant="outline" size="sm" className="h-8" onClick={scrollToToday}>Today</Button>
              <SavedViewsMenu
                projectKey={projectKey}
                viewId={prefs.viewId}
                payload={{
                  filters: { ...filters, groupBy, timeline: { zoom, deps: prefs.deps, sprints: prefs.sprints, milestones: prefs.milestones } } as Record<string, unknown>,
                  columns,
                  view_type: "timeline",
                }}
                onApply={(v) => setPrefs((p) => (v ? prefsFromView(v, p) : { ...p, viewId: null }))}
              />
            </>
          }
        />
      </div>

      {!ready ? (
        <TimelineBarsSkeleton />
      ) : empty ? (
        <Empty className="m-4 border md:m-6">
          <EmptyHeader>
            <EmptyMedia variant="icon">{Object.keys(filters).length ? <SearchX /> : <GanttChart />}</EmptyMedia>
            <EmptyTitle>{Object.keys(filters).length ? "No tickets match these filters" : "Nothing on the timeline yet"}</EmptyTitle>
            <EmptyDescription>Tickets show here once they have a start or due date. You can also drag an undated ticket onto the timeline.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
        <Legend colorBy={prefs.colorBy ?? "status"} items={items} people={people} />
        <div ref={scroller} className="relative max-h-[calc(100svh-2rem)] min-h-0 flex-1 overflow-auto overscroll-x-contain" data-testid="timeline">
          <div className="relative" style={{ width: leftW + width, minHeight: "100%" }}>
            {/* Header: months / days or weeks / sprints and milestones */}
            <div className="sticky top-0 z-30 flex border-b bg-background" style={{ height: HEAD_H }}>
              <div className="sticky left-0 z-10 flex shrink-0 items-end border-r bg-background px-3 pb-2 text-xs font-medium text-muted-foreground" style={{ width: leftW }}>
                <span className="flex-1">Ticket</span>
                {visibleCols.map((c) => <span key={c.id} className="shrink-0 truncate" style={{ width: c.width }}>{c.id === "assignee" || c.id === "priority" ? "" : c.label}</span>)}
              </div>
              <Scale start={range.start} days={days} ppd={ppd} zoom={zoom} today={today} sprints={sprints} milestones={milestones} />
            </div>

            {/* Background: weekends, sprints, milestones, today */}
            <div className="pointer-events-none absolute z-0" style={{ left: leftW, top: HEAD_H, width, height: bodyH }} aria-hidden>
              {zoom !== "month"
                ? Array.from({ length: days }).map((_, i) => {
                    const wd = dayDate(range.start + i).getUTCDay();
                    return wd === 0 || wd === 6 ? <div key={i} className="absolute inset-y-0 bg-muted/40" style={{ left: i * ppd, width: ppd }} /> : null;
                  })
                : null}
              {sprints.map((s, i) => {
                const a = toDay(s.start_at!);
                const b = toDay(s.end_at!);
                return <div key={s.id} className={cn("absolute inset-y-0 border-x border-dashed border-border/70", i % 2 ? "bg-muted/25" : "bg-muted/50", s.state === "active" && "bg-(--tone-blue)/[0.07]")} style={{ left: xOf(a), width: (b - a + 1) * ppd }} />;
              })}
              {milestones.map((ms) => <div key={ms.id} className="absolute inset-y-0 border-l border-dashed border-foreground/40" style={{ left: xOf(toDay(ms.target_date!)) + ppd / 2 }} />)}
              <div className="absolute inset-y-0 w-px bg-foreground/45" style={{ left: xOf(today) + ppd / 2 }} />
            </div>

            {/* Dependency arrows */}
            {prefs.deps && links.data?.length ? (
              <svg className="pointer-events-none absolute z-[5] overflow-visible text-muted-foreground" style={{ left: leftW, top: HEAD_H, width, height: bodyH }} aria-hidden>
                <defs>
                  <marker id="wl-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                    <path d="M0,0 L8,4 L0,8 z" fill="context-stroke" />
                  </marker>
                </defs>
                {links.data.map((l) => {
                  const a = spanOf(l.from_id);
                  const b = spanOf(l.to_id);
                  const ra = rowIndex.get(l.from_id);
                  const rb = rowIndex.get(l.to_id);
                  if (!a || !b || ra === undefined || rb === undefined) return null;
                  const x1 = xOf(a[1]) + ppd + 2;
                  const x2 = xOf(b[0]) - 2;
                  const y1 = ra * ROW_H + ROW_H / 2;
                  const y2 = rb * ROW_H + ROW_H / 2;
                  const late = b[0] <= a[1];
                  const d = x2 - x1 >= 16 ? `M${x1},${y1} H${x1 + 8} V${y2} H${x2}` : `M${x1},${y1} H${x1 + 8} V${y2 + (y2 > y1 ? -ROW_H / 2 : ROW_H / 2)} H${x2 - 10} V${y2} H${x2}`;
                  return <path key={l.id} d={d} fill="none" strokeWidth={1.5} className={late ? "stroke-(--tone-red)" : "stroke-current opacity-70"} markerEnd="url(#wl-arrow)" data-testid="dependency" />;
                })}
              </svg>
            ) : null}

            {/* Rows */}
            <div role="list" aria-label="Timeline" className="relative z-10">
              {rows.map((r) =>
                r.kind === "group" ? (
                  <GroupRow
                    key={`g:${r.group.id}`}
                    row={r}
                    leftW={leftW}
                    width={width}
                    xOf={xOf}
                    ppd={ppd}
                    onToggle={() => toggle(r.group)}
                    onOpenEpic={(it) => sheet.open(it.project_key, it.number)}
                    meta={m}
                    phone={phone}
                    visibleCols={visibleCols}
                    people={people}
                    today={today}
                  />
                ) : (
                  <ItemRowView
                    key={r.item.id}
                    item={r.item}
                    span={live(r.item, r.span)}
                    leftW={leftW}
                    width={width}
                    xOf={xOf}
                    ppd={ppd}
                    meta={m}
                    visibleCols={visibleCols}
                    people={people}
                    phone={phone}
                    canEdit={canEdit}
                    today={today}
                    dragging={drag?.id === r.item.id ? drag : null}
                    hoverDay={hover?.id === r.item.id ? hover.day : null}
                    newLen={NEW_LEN[zoom]}
                    colorBy={prefs.colorBy ?? "status"}
                    onOpen={() => sheet.open(r.item.project_key, r.item.number)}
                    onBegin={(e, mode, s, en) => begin(e, r.item, mode, s, en)}
                    onLaneDown={(e, lane) => {
                      if (!canEdit || e.button !== 0) return;
                      const d = dayAt(e, lane);
                      lane.setPointerCapture(e.pointerId);
                      setHover(null);
                      setDrag({ id: r.item.id, mode: "new", x0: e.clientX, s0: d, e0: d, s: d, e: d, moved: false });
                    }}
                    onLaneHover={(e, lane) => !drag && canEdit && setHover({ id: r.item.id, day: dayAt(e, lane) })}
                    onLaneLeave={() => setHover(null)}
                    onMove={moveDrag}
                    onEnd={() => endDrag(r.item)}
                  />
                ),
              )}
            </div>
          </div>
        </div>
        </>
      )}
    </div>
  );
}

/** What the bar colours mean, for the chosen "Colour by". */
function Legend({ colorBy, items, people }: { colorBy: ColorBy; items: ItemRow[]; people: Map<string, { display_name: string }> }) {
  let entries: { label: string; color: string }[];
  if (colorBy === "status") entries = STATUS_LEGEND;
  else if (colorBy === "priority") entries = ["urgent", "high", "medium", "low", "none"].map((p) => ({ label: p === "none" ? "No priority" : p[0]!.toUpperCase() + p.slice(1), color: PRIORITY_COLOR[p]! }));
  else {
    const ids = [...new Set(items.map((i) => i.assignee_id))];
    entries = ids
      .map((id) => (id ? { label: people.get(id)?.display_name ?? "Someone", color: personColor(id) } : { label: "Unassigned", color: "var(--muted-foreground)" }))
      .sort((a, b) => (a.label === "Unassigned" ? 1 : b.label === "Unassigned" ? -1 : a.label.localeCompare(b.label)));
  }
  const shown = entries.slice(0, 10);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-1.5 text-2xs text-muted-foreground md:px-4" aria-label="Colour key">
      <span className="font-medium">Colour: {COLOR_BY.find((c) => c.id === colorBy)?.label}</span>
      {shown.map((e) => (
        <span key={e.label} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ backgroundColor: e.color }} aria-hidden />
          {e.label}
        </span>
      ))}
      {entries.length > shown.length ? <span>+{entries.length - shown.length} more</span> : null}
      <span className="ml-auto hidden sm:inline">Done is faded and crossed out{colorBy === "status" ? "" : " · late has a red edge"}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Header scale                                                        */
/* ------------------------------------------------------------------ */

function Scale({
  start,
  days,
  ppd,
  zoom,
  today,
  sprints,
  milestones,
}: {
  start: number;
  days: number;
  ppd: number;
  zoom: TimelineZoom;
  today: number;
  sprints: ProjectMeta["sprints"];
  milestones: ProjectMeta["milestones"];
}) {
  const top: { x: number; w: number; label: string }[] = [];
  const bottom: { x: number; w: number; label: string; sub?: string; weekend?: boolean }[] = [];
  for (let i = 0; i < days; i++) {
    const d = dayDate(start + i);
    const first = d.getUTCDate() === 1 || i === 0;
    if (zoom === "month") {
      if (d.getUTCMonth() === 0 && d.getUTCDate() === 1) top.push({ x: i * ppd, w: 0, label: String(d.getUTCFullYear()) });
      else if (i === 0) top.push({ x: 0, w: 0, label: String(d.getUTCFullYear()) });
      if (first) bottom.push({ x: i * ppd, w: 0, label: MONTH.format(d) });
    } else {
      if (first) top.push({ x: i * ppd, w: 0, label: MONTH_YEAR.format(d) });
      if (zoom === "day") bottom.push({ x: i * ppd, w: ppd, label: String(d.getUTCDate()), sub: WEEKDAY.format(d), weekend: d.getUTCDay() === 0 || d.getUTCDay() === 6 });
      else if (d.getUTCDay() === 1) bottom.push({ x: i * ppd, w: 7 * ppd, label: SHORT.format(d) });
    }
  }
  for (let i = 0; i < top.length; i++) top[i]!.w = (top[i + 1]?.x ?? days * ppd) - top[i]!.x;
  if (zoom === "month") for (let i = 0; i < bottom.length; i++) bottom[i]!.w = (bottom[i + 1]?.x ?? days * ppd) - bottom[i]!.x;
  const x = (d: number) => (d - start) * ppd;
  return (
    <div className="relative shrink-0 text-xs" style={{ width: days * ppd }}>
      <div className="absolute inset-x-0 top-0 h-6 border-b">
        {top.map((t) => (
          <div key={t.x} className="absolute inset-y-0 truncate border-l px-2 leading-6 font-medium" style={{ left: t.x, width: t.w }}>
            <span className="sticky left-2">{t.label}</span>
          </div>
        ))}
      </div>
      <div className="absolute inset-x-0 top-6 h-6 border-b">
        {bottom.map((b) => (
          <div key={b.x} className={cn("absolute inset-y-0 truncate border-l border-border/60 text-muted-foreground", zoom === "day" ? "text-center leading-6" : "px-1.5 leading-6", b.weekend && "bg-muted/40")} style={{ left: b.x, width: b.w }}>
            {zoom === "day" ? (
              <>
                <span className="mr-0.5 text-3xs opacity-60">{b.sub}</span>
                {b.label}
              </>
            ) : (
              b.label
            )}
          </div>
        ))}
        <div className="absolute top-0.5 z-10 -translate-x-1/2 rounded-full bg-foreground px-1.5 text-3xs leading-4 font-medium text-background" style={{ left: x(today) + ppd / 2 }}>Today</div>
      </div>
      <div className="absolute inset-x-0 top-12 h-6">
        {sprints.map((s) => {
          const a = toDay(s.start_at!);
          const b = toDay(s.end_at!);
          return (
            <Tooltip key={s.id}>
              <TooltipTrigger asChild>
                <div className={cn("absolute top-1 h-4 truncate rounded-sm border px-1.5 text-3xs leading-[14px] text-muted-foreground", s.state === "active" ? "tint font-medium [--tint:var(--tone-blue)]" : "bg-muted")} style={{ left: x(a) + 1, width: Math.max((b - a + 1) * ppd - 2, 6) }}>
                  {s.name}
                </div>
              </TooltipTrigger>
              <TooltipContent>{s.name}: {fmtRange(a, b)}{s.state === "active" ? " (active)" : ""}</TooltipContent>
            </Tooltip>
          );
        })}
        {milestones.map((ms) => {
          const d = toDay(ms.target_date!);
          return (
            <Tooltip key={ms.id}>
              <TooltipTrigger asChild>
                <div className="absolute top-0.5 z-10 flex -translate-x-1/2 items-center gap-1 rounded-sm bg-background px-1 text-3xs leading-5 font-medium whitespace-nowrap" style={{ left: x(d) + ppd / 2 }}>
                  <Flag className={cn("size-3", ms.state === "done" ? "text-success" : "text-foreground")} />
                  {ms.name}
                </div>
              </TooltipTrigger>
              <TooltipContent>{ms.name}: {SHORT.format(dayDate(d))}</TooltipContent>
            </Tooltip>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Rows                                                                */
/* ------------------------------------------------------------------ */

type ColsProps = { visibleCols: typeof COLS; people: Map<string, { display_name: string; avatar_path: string | null; email: string; user_id: string }>; meta: ProjectMeta | undefined };

function Cells({ item, visibleCols, people, meta }: ColsProps & { item: ItemRow }) {
  const st = meta?.statuses.find((s) => s.id === item.status_id);
  const p = item.assignee_id ? people.get(item.assignee_id) : undefined;
  const s = span(item);
  return (
    <>
      {visibleCols.map((c) => (
        <span key={c.id} className="flex shrink-0 items-center truncate text-xs text-muted-foreground" style={{ width: c.width }}>
          {c.id === "key" ? <ItemKey done={item.status_category === "done"}>{item.key}</ItemKey> : null}
          {c.id === "assignee" ? p ? <UserAvatar user={p} size="xs" /> : <span className="size-5 rounded-full border border-dashed" role="img" aria-label="Unassigned" /> : null}
          {c.id === "status" && st ? (
            <span className="flex min-w-0 items-center gap-1.5">
              <StatusIcon category={st.category} color={st.color} className="size-3.5 shrink-0" />
              <span className="truncate">{st.name}</span>
            </span>
          ) : null}
          {c.id === "priority" ? <PriorityIcon priority={item.priority} id={item.priority_id} /> : null}
          {c.id === "dates" ? (s ? fmtRange(s[0], s[1]) : "No dates") : null}
        </span>
      ))}
    </>
  );
}

function GroupRow({
  row,
  leftW,
  width,
  xOf,
  ppd,
  onToggle,
  onOpenEpic,
  meta,
  phone,
  visibleCols,
  people,
  today,
}: {
  row: Extract<Row, { kind: "group" }>;
  leftW: number;
  width: number;
  xOf: (d: number) => number;
  ppd: number;
  onToggle: () => void;
  onOpenEpic: (it: ItemRow) => void;
  phone: boolean;
  today: number;
} & ColsProps) {
  const g = row.group;
  const epic = g.epic;
  const type = epic ? meta?.types.find((t) => t.id === epic.type_id) : undefined;
  const done = g.items.filter((i) => i.status_category === "done").length;
  const pct = g.items.length ? done / g.items.length : epic?.status_category === "done" ? 1 : 0;
  const s = row.span;
  const late = epic && s && s[1] < today && epic.status_category !== "done";
  // Epic bar colour: progress against time used between its dates (green on track, yellow/red behind).
  const epicColor = s ? progressColor(Math.round(pct * 100), { late: !!late, timeUsedPct: Math.max(0, Math.min(100, Math.round(((today - s[0]) / (s[1] - s[0] + 1)) * 100))) }) : "var(--tone-blue)";
  return (
    <div role="listitem" className="group/row flex border-b bg-muted/30" style={{ height: ROW_H }} data-group={g.id}>
      <div className="sticky left-0 z-20 -mb-px flex shrink-0 items-center gap-1.5 border-r bg-muted px-2 text-sm shadow-[inset_0_-1px_0_var(--border)] dark:bg-[color-mix(in_oklab,var(--muted)_70%,var(--background))]" style={{ width: leftW, height: ROW_H }}>
        <button type="button" onClick={onToggle} className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground" aria-expanded={!row.collapsed} aria-label={`${row.collapsed ? "Show" : "Hide"} tickets in ${g.label}`}>
          {row.collapsed ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
        </button>
        {phone ? null : epic ? <TypeIcon icon={type?.icon} color={type?.color} title={type?.name} /> : g.icon}
        <button
          type="button"
          className={cn("min-w-0 truncate text-left font-semibold", g.muted && "font-medium text-muted-foreground", epic && "hover:underline")}
          onClick={epic ? () => onOpenEpic(epic) : onToggle}
          title={g.label}
        >
          {g.label}
        </button>
        <span className={cn("mr-auto shrink-0 rounded bg-background/70 px-1 text-2xs text-muted-foreground tabular-nums", phone && "hidden")}>{g.items.length}</span>
        {epic && !phone ? <Cells item={epic} visibleCols={visibleCols} people={people} meta={meta} /> : null}
      </div>
      <div className="relative shrink-0" style={{ width }}>
        {s ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={epic ? () => onOpenEpic(epic) : onToggle}
                className={cn(
                  "absolute text-left text-xs font-semibold",
                  epic ? "top-[6px] flex h-6 items-center overflow-hidden rounded-full" : "top-[16px] h-1 rounded-full bg-(--chart-1)/40",
                )}
                style={{ left: xOf(s[0]), width: Math.max((s[1] - s[0] + 1) * ppd, 8), ...(epic ? { background: `color-mix(in oklab, ${epicColor} 18%, var(--background))`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${epicColor} 45%, transparent)` } : null) }}
                aria-label={`${g.label}: ${fmtRange(s[0], s[1])}`}
                data-testid="group-bar"
              >
                {epic ? <span className="absolute inset-y-0 left-0" style={{ width: `${Math.round(pct * 100)}%`, backgroundColor: `color-mix(in oklab, ${epicColor} 38%, transparent)` }} /> : null}
                {epic && (s[1] - s[0] + 1) * ppd > 90 ? (
                  <span className="relative flex w-full min-w-0 items-center gap-2 px-2.5">
                    <span className="sticky truncate" style={{ left: leftW + 10 }}>{g.label}</span>
                    {g.items.length ? <span className="ml-auto shrink-0 font-semibold tabular-nums">{Math.round(pct * 100)}%</span> : null}
                  </span>
                ) : null}
              </button>
            </TooltipTrigger>
            <TooltipContent>
              {g.label}: {fmtRange(s[0], s[1])}
              {g.items.length ? ` · ${done} of ${g.items.length} done` : ""}
            </TooltipContent>
          </Tooltip>
        ) : g.id === NO_DATES ? (
          <span className="sticky inline-block pl-3 text-xs leading-9 whitespace-nowrap text-muted-foreground" style={{ left: leftW }}>{phone ? "Tap a row below to give it dates" : "Drag along a row below to give a ticket dates"}</span>
        ) : null}
      </div>
    </div>
  );
}

function ItemRowView({
  item,
  span: s,
  leftW,
  width,
  xOf,
  ppd,
  meta,
  visibleCols,
  people,
  phone,
  canEdit,
  today,
  dragging,
  hoverDay,
  newLen,
  onOpen,
  onBegin,
  onLaneDown,
  onLaneHover,
  onLaneLeave,
  onMove,
  onEnd,
  colorBy,
}: {
  colorBy: ColorBy;
  item: ItemRow;
  span: [number, number] | null;
  leftW: number;
  width: number;
  xOf: (d: number) => number;
  ppd: number;
  phone: boolean;
  canEdit: boolean;
  today: number;
  dragging: Drag | null;
  hoverDay: number | null;
  newLen: number;
  onOpen: () => void;
  onBegin: (e: ReactPointerEvent<HTMLElement>, mode: Drag["mode"], s: number, e2: number) => void;
  onLaneDown: (e: ReactPointerEvent<HTMLDivElement>, lane: HTMLDivElement) => void;
  onLaneHover: (e: ReactPointerEvent<HTMLDivElement>, lane: HTMLDivElement) => void;
  onLaneLeave: () => void;
  onMove: (e: ReactPointerEvent<HTMLElement>, lane?: HTMLElement | null) => void;
  onEnd: () => void;
} & ColsProps) {
  const type = meta?.types.find((t) => t.id === item.type_id);
  const done = item.status_category === "done";
  const late = s && s[1] < today && !done;
  const st = meta?.statuses.find((x) => x.id === item.status_id);
  const lane = useRef<HTMLDivElement>(null);
  const barW = s ? Math.max((s[1] - s[0] + 1) * ppd, 8) : 0;
  const label = barW > 72;
  const who = item.assignee_id ? people.get(item.assignee_id) : undefined;
  return (
    <div role="listitem" className="flex border-b border-border/60 hover:bg-muted/30" style={{ height: ROW_H }} data-item={item.key}>
      <div className={cn("sticky left-0 z-20 -mb-px flex shrink-0 items-center gap-2 border-r bg-background pr-2 text-sm", phone ? "pl-3" : "pl-9")} style={{ width: leftW, height: ROW_H, boxShadow: "inset 0 -1px 0 color-mix(in oklab, var(--border) 60%, transparent)" }}>
        {phone ? null : <TypeIcon icon={type?.icon} color={type?.color} title={type?.name} />}
        <button type="button" onClick={onOpen} className={cn("min-w-0 flex-1 truncate text-left hover:underline", done && "text-muted-foreground line-through decoration-muted-foreground/50")} title={`${item.key} ${item.title}`}>
          {item.title}
        </button>
        <Cells item={item} visibleCols={visibleCols} people={people} meta={meta} />
      </div>
      <div
        ref={lane}
        className={cn("relative shrink-0", !s && canEdit && "cursor-crosshair")}
        style={{ width }}
        onPointerDown={!s ? (e) => lane.current && onLaneDown(e, lane.current) : undefined}
        onPointerMove={(e) => {
          if (dragging) onMove(e, lane.current);
          else if (!s && lane.current) onLaneHover(e, lane.current);
        }}
        onPointerUp={dragging?.mode === "new" ? onEnd : undefined}
        onPointerLeave={!s ? onLaneLeave : undefined}
      >
        {s ? (
          <div
            role="button"
            tabIndex={0}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen())}
            onPointerDown={canEdit ? (e) => onBegin(e, "move", s[0], s[1]) : undefined}
            onPointerMove={(e) => dragging && onMove(e)}
            onPointerUp={dragging ? onEnd : undefined}
            onClick={canEdit ? undefined : onOpen}
            className={cn(
              "group/bar absolute top-[6px] flex h-6 items-center rounded-full text-xs font-medium text-foreground outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/50",
              canEdit ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
              // Colour from "Colour by"; done is faded and crossed out, late gets a red edge.
              done && "opacity-70",
              late && colorBy !== "status" && "ring-1 ring-(--tone-red)/70",
              dragging?.moved && "z-10 opacity-90 ring-2 ring-ring/40",
            )}
            style={{
              left: xOf(s[0]),
              width: barW,
              background: `color-mix(in oklab, ${barColor(item, colorBy, !!late)} 30%, var(--background))`,
              boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${barColor(item, colorBy, !!late)} 55%, transparent)`,
            } as CSSProperties}
            aria-label={`${item.key} ${item.title}: ${fmtRange(s[0], s[1])}`}
            data-testid="bar"
          >
            {canEdit ? <span className="absolute inset-y-0 -left-1 w-2.5 cursor-ew-resize rounded-l-full group-hover/bar:bg-foreground/15" onPointerDown={(e) => onBegin(e, "start", s[0], s[1])} aria-hidden /> : null}
            {barW >= 22 && st ? (
              <span className="sticky ml-1.5 flex shrink-0" style={{ left: leftW }} title={st.name}>
                <StatusIcon category={st.category} color={st.color} className="size-3.5" />
              </span>
            ) : null}
            {label ? <span className={cn("sticky min-w-0 flex-1 truncate pr-2 pl-1.5", done && "line-through decoration-current/40")} style={{ left: leftW + 20 }}>{item.title}</span> : null}
            {barW >= 96 && who ? <UserAvatar user={who} size="xs" className="mr-0.5 shrink-0 ring-2 ring-background" /> : null}
            {canEdit ? <span className="absolute inset-y-0 -right-1 w-2.5 cursor-ew-resize rounded-r-full group-hover/bar:bg-foreground/15" onPointerDown={(e) => onBegin(e, "end", s[0], s[1])} aria-hidden /> : null}
          </div>
        ) : null}
        {s && !label && !phone ? <span className="pointer-events-none absolute top-0 truncate text-xs leading-9 text-muted-foreground" style={{ left: xOf(s[1]) + ppd + 6, maxWidth: 260 }}>{item.title}</span> : null}
        {s && dragging?.moved ? (
          <span className="pointer-events-none absolute -top-0.5 z-20 rounded bg-popover px-1.5 text-3xs leading-4 whitespace-nowrap text-popover-foreground shadow" style={{ left: xOf(s[0]) }}>
            {fmtRange(s[0], s[1])}
          </span>
        ) : null}
        {!s && dragging?.mode === "new" ? (
          <div className="pointer-events-none absolute top-[6px] h-6 rounded-full border border-dashed border-foreground/50 bg-foreground/10" style={{ left: xOf(dragging.s), width: (dragging.e - dragging.s + 1) * ppd }}>
            <span className="absolute -top-4 left-0 text-3xs whitespace-nowrap text-muted-foreground">{fmtRange(dragging.s, dragging.e)}</span>
          </div>
        ) : !s && hoverDay !== null ? (
          <div className="pointer-events-none absolute top-[6px] h-6 rounded-full border border-dashed border-foreground/30" style={{ left: xOf(hoverDay), width: newLen * ppd }} />
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Display menu                                                        */
/* ------------------------------------------------------------------ */

function DisplayMenu({ prefs, set, scrum }: { prefs: Prefs; set: <K extends keyof Prefs>(k: K, v: Prefs[K]) => void; scrum: boolean }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-8" aria-label="Display">
          <Columns3 /> <span className="hidden sm:inline">Display</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-4 p-3">
        <div className="grid grid-cols-[1fr_auto] items-center gap-2 text-sm">
          <span className="flex items-center gap-2 text-muted-foreground">
            <Layers className="size-4" /> Group by
          </span>
          <Select value={prefs.groupBy} onValueChange={(v) => (set("groupBy", v as TimelineGroup), set("toggled", []))}>
            <SelectTrigger size="sm" className="w-32" aria-label="Group by">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {GROUPS.filter((g) => !g.scrumOnly || scrum).map((g) => <SelectItem key={g.id} value={g.id}>{g.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-[1fr_auto] items-center gap-2 text-sm">
          <span className="flex items-center gap-2 text-muted-foreground">
            <Palette className="size-4" /> Colour by
          </span>
          <Select value={prefs.colorBy ?? "status"} onValueChange={(v) => set("colorBy", v as ColorBy)}>
            <SelectTrigger size="sm" className="w-32" aria-label="Colour by">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COLOR_BY.map((c) => <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2.5 text-sm">
          <Toggle label="Dependencies" hint="Arrows between blocking tickets" checked={prefs.deps} onChange={(c) => set("deps", c)} />
          {scrum ? <Toggle label="Sprints" checked={prefs.sprints} onChange={(c) => set("sprints", c)} /> : null}
          <Toggle label="Milestones" checked={prefs.milestones} onChange={(c) => set("milestones", c)} />
          <Toggle label="Completed tickets" checked={prefs.filters.include_done !== false} onChange={(c) => set("filters", { ...prefs.filters, include_done: c ? undefined : false })} />
        </div>
        <div>
          <div className="mb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">Columns</div>
          <div className="flex flex-wrap gap-1.5">
            <span className="h-7 rounded-md border border-primary/30 bg-primary/10 px-2 text-xs leading-[26px] font-medium text-primary opacity-70" title="Always shown">Title</span>
            {COLS.map((c) => {
              const on = prefs.columns.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set("columns", on ? prefs.columns.filter((x) => x !== c.id) : COLS.map((x) => x.id).filter((x) => x === c.id || prefs.columns.includes(x)))}
                  className={cn("h-7 rounded-md border px-2 text-xs transition-colors", on ? "border-primary/30 bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground")}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-muted-foreground sm:hidden">On a phone only the title is shown.</p>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (c: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-2">
      <span>
        {label}
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      </span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { GanttChart, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TimelineBarsSkeleton } from "@/components/app/skeletons";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { usePeople } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";
import { FiltersBar } from "../filters-bar";
import { useItems, useProjectLinks, useProjectMeta, useUpdateItem } from "../hooks";
import { useItemSheet } from "../item-sheet";
import { SavedViewsMenu } from "../saved-views-menu";
import type { ItemFilters, ItemRow } from "../types";
import { COLS, DAY_MS, MIN_SPAN, NEW_LEN, NO_DATES, PAD, PHONE_LEFT_W, PX, TITLE_W, dayDate, fromDay, loadPrefs, localToday, prefsFromView, prefsKey, span, toDay } from "./model";
import type { Group, Prefs, Row, TimelineGroup, TimelineZoom } from "./model";
import { HEAD_H, ROW_H, buildGroups, usePhone } from "./grouping";
import type { Drag } from "./grouping";
import { GroupRow, ItemRowView, Legend, Scale } from "./render";
import { DisplayMenu } from "./display-menu";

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
                <ToggleGroupItem value="day">Days</ToggleGroupItem>
                <ToggleGroupItem value="week">Weeks</ToggleGroupItem>
                <ToggleGroupItem value="month">Months</ToggleGroupItem>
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


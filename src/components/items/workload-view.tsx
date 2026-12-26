"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { CalendarOff, ChevronLeft, ChevronRight, MoreHorizontal, Plane, Trash2, Users } from "lucide-react";
import { ItemKey } from "@/components/common/chips";
import { TypeIcon } from "@/components/common/item-meta";
import { UserAvatar } from "@/components/common/user-avatar";
import { PendingButton } from "@/components/common/pending-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WorkloadGridSkeleton } from "@/components/app/skeletons";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useMe, usePeople } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";
import { FiltersBar } from "./filters-bar";
import { useItems, useProjectMeta, useUpdateItem, useWorkload, useWorkloadMutations, type CapacityRow, type TimeOff } from "./hooks";
import { useItemSheet } from "./item-sheet";
import type { ItemFilters, ItemRow, ProjectMeta } from "./types";

export type WorkloadUnit = "points" | "hours" | "tickets";
type Prefs = { filters: ItemFilters; unit: WorkloadUnit | null; weekOffset: number; showDone: boolean };
const prefsKey = (k: string) => `workloop:workload:${k}`;
function loadPrefs(k: string): Prefs {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(prefsKey(k)) : null;
    if (raw) return { filters: {}, unit: null, weekOffset: 0, showDone: false, ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return { filters: {}, unit: null, weekOffset: 0, showDone: false };
}

/* Dates as whole UTC days */
const DAY_MS = 86_400_000;
const toDay = (s: string) => Math.floor(Date.parse(`${s.slice(0, 10)}T00:00:00Z`) / DAY_MS);
const fromDay = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
const weekday = (n: number) => new Date(n * DAY_MS).getUTCDay();
const mondayOf = (n: number) => n - ((weekday(n) + 6) % 7);
const localToday = () => {
  const d = new Date();
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
};
const SHORT = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const fmt = (n: number) => SHORT.format(new Date(n * DAY_MS));
const isWorkday = (n: number) => weekday(n) !== 0 && weekday(n) !== 6;
function workdays(a: number, b: number) {
  let n = 0;
  for (let d = a; d <= b; d++) if (isWorkday(d)) n++;
  return n;
}

type Column = { id: string; label: string; sub?: string; start: number | null; end: number | null; sprintId?: string | null; kind: "sprint" | "week" | "backlog" | "nodate"; active?: boolean };
const UNASSIGNED = "__unassigned";

const unitLabel: Record<WorkloadUnit, { short: string; one: string; many: string }> = {
  points: { short: "pts", one: "point", many: "points" },
  hours: { short: "h", one: "hour", many: "hours" },
  tickets: { short: "", one: "ticket", many: "tickets" },
};
const fmtNum = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ""));

/** Project workload: how much each person has in each sprint (or week), against their capacity. */
export function WorkloadView({ projectKey }: { projectKey: string }) {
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
  const setFilters = useCallback((f: ItemFilters) => setPrefs((p) => ({ ...p, filters: f })), []);
  const [today] = useState(localToday);
  const unit: WorkloadUnit = prefs.unit ?? (m?.project.estimate_type === "points" ? "points" : "tickets");
  const scrum = m?.project.method !== "kanban";

  // Columns: the project's sprints, or weeks when it has none.
  const columns: Column[] = useMemo(() => {
    const sprints = (m?.sprints ?? []).filter((s) => s.start_at && s.end_at);
    if (scrum && sprints.length) {
      const closed = sprints.filter((s) => s.state === "closed").sort((a, b) => a.start_at!.localeCompare(b.start_at!)).slice(-1);
      const open = sprints.filter((s) => s.state !== "closed").sort((a, b) => a.start_at!.localeCompare(b.start_at!));
      const cols: Column[] = [...closed, ...open].map((s) => {
        const a = toDay(s.start_at!);
        const b = toDay(s.end_at!);
        return { id: s.id, label: s.name, sub: `${fmt(a)} – ${fmt(b)}`, start: a, end: b, sprintId: s.id, kind: "sprint", active: s.state === "active" };
      });
      cols.push({ id: "__backlog", label: "Backlog", sub: "Not in a sprint", start: null, end: null, sprintId: null, kind: "backlog" });
      return cols;
    }
    const first = mondayOf(today) - 7 + prefs.weekOffset * 7;
    const cols: Column[] = Array.from({ length: 8 }, (_, i) => {
      const a = first + i * 7;
      return { id: `w${a}`, label: i === 0 && prefs.weekOffset === 0 ? "Last week" : a === mondayOf(today) ? "This week" : `Week of ${fmt(a)}`, sub: `${fmt(a)} – ${fmt(a + 6)}`, start: a, end: a + 6, kind: "week", active: a === mondayOf(today) };
    });
    cols.push({ id: "__nodate", label: "No date", sub: "No start or due date", start: null, end: null, kind: "nodate" });
    return cols;
  }, [m, scrum, today, prefs.weekOffset]);
  const sprintMode = columns.some((c) => c.kind === "sprint");
  const dated = columns.filter((c) => c.start !== null);
  const from = fromDay(dated.length ? Math.min(...dated.map((c) => c.start!)) : today);
  const to = fromDay(dated.length ? Math.max(...dated.map((c) => c.end!)) : today);

  const list = useItems(projectKey, { ...prefs.filters, include_done: prefs.showDone ? undefined : false, limit: 1000 });
  const epicTypes = useMemo(() => new Set((m?.types ?? []).filter((t) => t.level === "epic").map((t) => t.id)), [m]);
  // Epics hold other tickets, so only the work inside them counts.
  const items = useMemo(() => (list.data?.items ?? []).filter((i) => !epicTypes.has(i.type_id)), [list.data, epicTypes]);
  const wl = useWorkload(projectKey, from, to);
  const { data: peopleList } = usePeople();
  const { data: me } = useMe();
  const people = useMemo(() => new Map((peopleList ?? []).map((p) => [p.user_id, p])), [peopleList]);
  const update = useUpdateItem();
  const mut = useWorkloadMutations(projectKey);
  const sheet = useItemSheet();
  const canEdit = m?.project.my_role === "admin" || m?.project.my_role === "member";
  const canCap = !!wl.data?.can_set_capacity;
  const canManagePeople = !!me?.permissions?.includes("people.manage");
  const myId = me?.user.user_id;

  const colOf = useCallback(
    (it: ItemRow): string | null => {
      if (sprintMode) {
        if (it.sprint_id && columns.some((c) => c.sprintId === it.sprint_id)) return it.sprint_id;
        return it.sprint_id ? null : "__backlog";
      }
      const d = it.due_date ?? it.start_date;
      if (!d) return "__nodate";
      const n = toDay(d);
      return columns.find((c) => c.start !== null && n >= c.start && n <= c.end!)?.id ?? null;
    },
    [columns, sprintMode],
  );
  const valueOf = useCallback((it: ItemRow) => (unit === "tickets" ? 1 : unit === "points" ? (it.story_points ?? 0) : Number(it.estimate_hours ?? 0)), [unit]);

  // Rows: people in the project, anyone with work here, anyone with capacity; then Unassigned.
  const rowIds = useMemo(() => {
    const ids = new Set<string>(wl.data?.member_ids ?? []);
    for (const it of items) if (it.assignee_id) ids.add(it.assignee_id);
    for (const c of wl.data?.capacity ?? []) ids.add(c.user_id);
    const arr = [...ids].filter((id) => people.has(id)).sort((a, b) => (people.get(a)!.display_name).localeCompare(people.get(b)!.display_name));
    return [...arr, UNASSIGNED];
  }, [wl.data, items, people]);

  const cells = useMemo(() => {
    const map = new Map<string, ItemRow[]>();
    for (const it of items) {
      const c = colOf(it);
      if (!c) continue;
      const k = `${it.assignee_id ?? UNASSIGNED}|${c}`;
      map.set(k, [...(map.get(k) ?? []), it]);
    }
    for (const v of map.values()) v.sort((a, b) => valueOf(b) - valueOf(a) || a.number - b.number);
    return map;
  }, [items, colOf, valueOf]);

  const capFor = (userId: string, col: Column): { cap: number | null; base: number | null; away: number; days: number; override: boolean } => {
    const rows = wl.data?.capacity ?? [];
    const def = rows.find((c) => c.user_id === userId && !c.sprint_id);
    const own = col.sprintId ? rows.find((c) => c.user_id === userId && c.sprint_id === col.sprintId) : undefined;
    const pick = (r?: CapacityRow) => (r ? (unit === "points" ? r.points : unit === "hours" ? r.hours : null) : null);
    const base = pick(own) ?? pick(def);
    if (col.start === null || col.end === null) return { cap: null, base, away: 0, days: 0, override: !!own };
    const days = workdays(col.start, col.end);
    const off = new Set<number>();
    for (const t of wl.data?.time_off ?? []) {
      if (t.user_id !== userId) continue;
      for (let d = Math.max(toDay(t.starts_on), col.start); d <= Math.min(toDay(t.ends_on), col.end); d++) if (isWorkday(d)) off.add(d);
    }
    const away = off.size;
    const cap = base == null || unit === "tickets" ? null : days ? (base * (days - away)) / days : base;
    return { cap, base, away, days, override: !!own };
  };

  const [over, setOver] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [timeOffFor, setTimeOffFor] = useState<string | null>(null);
  const onDrop = (e: DragEvent, userId: string, col: Column) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData("text/workloop-item");
    const it = items.find((i) => i.id === id);
    if (!it || !canEdit) return;
    const assignee_id = userId === UNASSIGNED ? null : userId;
    const patch: Record<string, unknown> = {};
    if (assignee_id !== it.assignee_id) patch.assignee_id = assignee_id;
    if (sprintMode) {
      const sid = col.kind === "backlog" ? null : col.sprintId;
      if (sid !== it.sprint_id) patch.sprint_id = sid;
    } else if (col.kind === "week") {
      const anchor = it.due_date ?? it.start_date;
      if (anchor) {
        const delta = col.start! - mondayOf(toDay(anchor));
        if (delta) {
          if (it.start_date) patch.start_date = fromDay(toDay(it.start_date) + delta);
          if (it.due_date) patch.due_date = fromDay(toDay(it.due_date) + delta);
        }
      } else patch.due_date = fromDay(Math.min(col.start! + 4, col.end!));
    }
    if (Object.keys(patch).length) update.mutate({ item: it, patch });
  };

  const ready = !!m && !!list.data && !!wl.data;
  const scroller = useRef<HTMLDivElement>(null);
  const activeIndex = columns.findIndex((c) => c.active);
  useLayoutEffect(() => {
    if (ready && scroller.current && activeIndex > 0) scroller.current.scrollLeft = (activeIndex - (window.innerWidth < 640 ? 0 : 1)) * 228;
  }, [ready, activeIndex]);
  const colTotals = columns.map((c) => {
    let load = 0;
    let cap = 0;
    let hasCap = false;
    for (const r of rowIds) {
      for (const it of cells.get(`${r}|${c.id}`) ?? []) load += valueOf(it);
      if (r !== UNASSIGNED) {
        const x = capFor(r, c).cap;
        if (x != null) {
          cap += x;
          hasCap = true;
        }
      }
    }
    return { load, cap: hasCap ? cap : null };
  });

  const COL_W = 228;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b px-3 py-2.5 md:px-6">
        <FiltersBar
          meta={m}
          filters={prefs.filters}
          onChange={setFilters}
          groupBy="none"
          onGroupBy={() => {}}
          columns={[]}
          onColumns={() => {}}
          scrum={scrum}
          display={
            <label className="flex h-8 cursor-pointer items-center gap-2 rounded-md border px-2.5 text-sm">
              <Switch checked={prefs.showDone} onCheckedChange={(c) => setPrefs((p) => ({ ...p, showDone: c }))} aria-label="Count completed tickets" />
              <span className="hidden sm:inline">Completed</span>
            </label>
          }
          right={
            <>
              <ToggleGroup type="single" size="sm" variant="outline" value={unit} onValueChange={(v) => v && setPrefs((p) => ({ ...p, unit: v as WorkloadUnit }))} aria-label="Count by">
                <ToggleGroupItem value="points" className="px-2.5 text-xs">Points</ToggleGroupItem>
                <ToggleGroupItem value="hours" className="px-2.5 text-xs">Hours</ToggleGroupItem>
                <ToggleGroupItem value="tickets" className="px-2.5 text-xs">Tickets</ToggleGroupItem>
              </ToggleGroup>
              {!sprintMode ? (
                <div className="flex items-center">
                  <Button variant="outline" size="icon-sm" className="size-8 rounded-r-none" aria-label="Earlier weeks" onClick={() => setPrefs((p) => ({ ...p, weekOffset: p.weekOffset - 4 }))}><ChevronLeft /></Button>
                  <Button variant="outline" size="sm" className="h-8 rounded-none border-x-0" onClick={() => setPrefs((p) => ({ ...p, weekOffset: 0 }))}>Today</Button>
                  <Button variant="outline" size="icon-sm" className="size-8 rounded-l-none" aria-label="Later weeks" onClick={() => setPrefs((p) => ({ ...p, weekOffset: p.weekOffset + 4 }))}><ChevronRight /></Button>
                </div>
              ) : null}
            </>
          }
        />
      </div>

      {!ready ? (
        <WorkloadGridSkeleton />
      ) : rowIds.length <= 1 && items.length === 0 ? (
        <Empty className="m-4 border md:m-6">
          <EmptyHeader>
            <EmptyMedia variant="icon"><Users /></EmptyMedia>
            <EmptyTitle>No one has work here yet</EmptyTitle>
            <EmptyDescription>Assign tickets to people, and give them an estimate, to see who has room for more.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div ref={scroller} className="relative max-h-[calc(100svh-2rem)] min-h-0 flex-1 overflow-auto overscroll-x-contain" data-testid="workload">
          <div className="min-w-max">
            {/* Column headers */}
            <div className="sticky top-0 z-20 flex border-b bg-background">
              <div className="sticky left-0 z-10 flex shrink-0 items-end border-r bg-background px-3 pb-2 text-xs font-medium text-muted-foreground w-[200px] max-sm:w-[132px]">
                Person
              </div>
              {columns.map((c, i) => (
                <div key={c.id} className={cn("shrink-0 border-r px-3 py-2", c.active && "bg-muted/50")} style={{ width: COL_W }}>
                  <div className="flex items-center gap-1.5 text-sm font-semibold">
                    <span className="truncate">{c.label}</span>
                    {c.active ? <span className="tint rounded border px-1 text-[10px] font-medium [--tint:var(--tone-blue)]">{c.kind === "sprint" ? "Active" : "Now"}</span> : null}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="truncate">{c.sub}</span>
                    <span className="shrink-0 tabular-nums">
                      {fmtNum(colTotals[i]!.load)}
                      {colTotals[i]!.cap != null ? ` / ${fmtNum(colTotals[i]!.cap!)}` : ""} {unitLabel[unit].short}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* People */}
            {rowIds.map((rid) => {
              const p = rid === UNASSIGNED ? null : people.get(rid)!;
              const open = expanded.has(rid);
              const canTimeOff = rid !== UNASSIGNED && (rid === myId || canManagePeople);
              const awayNow = rid !== UNASSIGNED ? (wl.data?.time_off ?? []).filter((t) => t.user_id === rid) : [];
              return (
                <div key={rid} className="flex border-b" data-person={p?.display_name ?? "Unassigned"}>
                  <div className="sticky left-0 z-10 flex shrink-0 items-start gap-2 border-r bg-background px-3 py-2.5 w-[200px] max-sm:w-[132px]">
                    {p ? <UserAvatar user={p} size="sm" /> : <span className="size-6 shrink-0 rounded-full border border-dashed" />}
                    <div className="min-w-0 flex-1">
                      <div className={cn("truncate text-sm font-medium", !p && "text-muted-foreground")}>{p?.display_name ?? "Unassigned"}</div>
                      {awayNow.length ? (
                        <div className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                          <Plane className="size-3 shrink-0" />
                          {awayNow.length === 1 ? `Away ${fmtRange(awayNow[0]!)}` : `${awayNow.length} times away`}
                        </div>
                      ) : null}
                    </div>
                    {canTimeOff ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" className="-mr-1.5 size-6 text-muted-foreground" aria-label={`More for ${p!.display_name}`}><MoreHorizontal /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start">
                          <DropdownMenuItem onSelect={() => setTimeOffFor(rid)}><CalendarOff /> Time off…</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : null}
                  </div>
                  {columns.map((c) => {
                    const its = cells.get(`${rid}|${c.id}`) ?? [];
                    const load = its.reduce((n, it) => n + valueOf(it), 0);
                    const cap = rid === UNASSIGNED ? null : capFor(rid, c);
                    const ratio = cap?.cap ? load / cap.cap : cap?.cap === 0 && load > 0 ? 2 : 0;
                    const tone = cap?.cap == null ? "none" : ratio > 1 ? "over" : ratio >= 0.85 ? "near" : "ok";
                    const key = `${rid}|${c.id}`;
                    const shown = open ? its : its.slice(0, 3);
                    const droppable = canEdit && c.kind !== "nodate";
                    return (
                      <div
                        key={c.id}
                        className={cn(
                          "relative flex shrink-0 flex-col gap-1.5 border-r p-2 transition-colors",
                          c.active && "bg-muted/25",
                          // A light colour when there's work: green fits, yellow nearly full, red over, blue no capacity set.
                          load > 0 && tone === "ok" && "bg-(--tone-green)/[0.1]",
                          load > 0 && tone === "none" && "bg-(--tone-blue)/[0.09]",
                          tone === "near" && "bg-(--tone-yellow)/[0.11]",
                          tone === "over" && "bg-(--tone-red)/[0.08]",
                          over === key && "bg-foreground/[0.06] ring-2 ring-foreground/30 ring-inset",
                        )}
                        style={{ width: COL_W, minHeight: 84 }}
                        onDragOver={droppable ? (e) => (e.preventDefault(), over !== key && setOver(key)) : undefined}
                        onDragLeave={droppable ? () => over === key && setOver(null) : undefined}
                        onDrop={droppable ? (e) => onDrop(e, rid, c) : undefined}
                        data-cell={key}
                        data-tone={tone}
                      >
                        <CellHeader load={load} cap={cap} unit={unit} tone={tone} canCap={canCap && rid !== UNASSIGNED && unit !== "tickets"} column={c} onSave={(v, sprintOnly) => mut.setCapacity.mutate({ user_id: rid, sprint_id: sprintOnly ? c.sprintId : null, ...v })} rows={wl.data!.capacity.filter((x) => x.user_id === rid)} pending={mut.setCapacity.isPending} />
                        {shown.map((it) => (
                          <Chip key={it.id} it={it} meta={m} unit={unit} canDrag={canEdit} onOpen={() => sheet.open(it.project_key, it.number)} />
                        ))}
                        {its.length > 3 ? (
                          <button type="button" className="self-start text-xs text-muted-foreground hover:text-foreground" onClick={() => setExpanded((s) => { const n = new Set(s); if (n.has(rid)) n.delete(rid); else n.add(rid); return n; })}>
                            {open ? "Show less" : `${its.length - 3} more`}
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <TimeOffDialog
        userId={timeOffFor}
        name={timeOffFor ? (people.get(timeOffFor)?.display_name ?? "") : ""}
        isMe={timeOffFor === myId}
        entries={(wl.data?.time_off ?? []).filter((t) => t.user_id === timeOffFor)}
        onClose={() => setTimeOffFor(null)}
        mut={mut}
      />
    </div>
  );
}

function fmtRange(t: Pick<TimeOff, "starts_on" | "ends_on">) {
  const a = toDay(t.starts_on);
  const b = toDay(t.ends_on);
  return a === b ? fmt(a) : `${fmt(a)} – ${fmt(b)}`;
}

function CellHeader({
  load,
  cap,
  unit,
  tone,
  canCap,
  column,
  rows,
  onSave,
  pending,
}: {
  load: number;
  cap: { cap: number | null; base: number | null; away: number; days: number; override: boolean } | null;
  unit: WorkloadUnit;
  tone: "none" | "ok" | "near" | "over";
  canCap: boolean;
  column: Column;
  rows: CapacityRow[];
  onSave: (v: { points: number | null; hours: number | null }, sprintOnly: boolean) => void;
  pending: boolean;
}) {
  const u = unitLabel[unit];
  const pct = cap?.cap ? Math.min(load / cap.cap, 1) : 0;
  const text = (
    <span className="tabular-nums">
      <span className="font-semibold text-foreground">{fmtNum(load)}</span>
      {cap?.cap != null ? <span> / {fmtNum(cap.cap)}</span> : null} {unit === "tickets" ? (load === 1 ? u.one : u.many) : u.short}
    </span>
  );
  const meter =
    cap?.cap != null ? (
      <div className="h-1 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", tone === "over" ? "bg-(--tone-red)" : tone === "near" ? "bg-(--tone-yellow)" : "bg-(--tone-green)")} style={{ width: `${Math.round(pct * 100)}%` }} />
      </div>
    ) : null;
  const status = tone === "over" ? <span className="font-medium text-red-600 dark:text-red-400">Over by {fmtNum(load - (cap?.cap ?? 0))}</span> : tone === "near" ? <span className="font-medium text-amber-600 dark:text-amber-400">Nearly full</span> : null;
  if (column.kind === "backlog" || column.kind === "nodate") return <div className="text-xs text-muted-foreground">{text}</div>;
  const head = (
    <div className="space-y-1 text-left text-xs text-muted-foreground">
      <div className="flex items-center justify-between gap-2">
        {text}
        {status}
      </div>
      {meter}
      {cap && cap.away > 0 ? (
        <div className="flex items-center gap-1"><Plane className="size-3" /> Away {cap.away} {cap.away === 1 ? "day" : "days"}{cap.base != null && unit !== "tickets" ? `, capacity ${fmtNum(cap.base)} → ${fmtNum(cap.cap ?? 0)}` : ""}</div>
      ) : null}
      {canCap && cap?.base == null ? <div className="text-[11px] opacity-70">No capacity set</div> : null}
    </div>
  );
  if (!canCap) return head;
  return (
    <CapacityPopover column={column} rows={rows} onSave={onSave} pending={pending}>
      <button type="button" className="-m-1 rounded p-1 hover:bg-accent/60" aria-label="Set capacity">{head}</button>
    </CapacityPopover>
  );
}

function CapacityPopover({ column, rows, onSave, pending, children }: { column: Column; rows: CapacityRow[]; onSave: (v: { points: number | null; hours: number | null }, sprintOnly: boolean) => void; pending: boolean; children: ReactNode }) {
  const def = rows.find((r) => !r.sprint_id);
  const own = column.sprintId ? rows.find((r) => r.sprint_id === column.sprintId) : undefined;
  const [open, setOpen] = useState(false);
  const [sprintOnly, setSprintOnly] = useState(!!own);
  const start = (sprintOnly ? own : def) ?? def;
  const [points, setPoints] = useState(start?.points != null ? String(start.points) : "");
  const [hours, setHours] = useState(start?.hours != null ? String(start.hours) : "");
  const num = (s: string) => (s.trim() === "" ? null : Math.max(0, Number(s)));
  const every = column.kind === "sprint" ? "every sprint" : "every week";
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          const r = own ?? def;
          setSprintOnly(!!own);
          setPoints(r?.points != null ? String(r.points) : "");
          setHours(r?.hours != null ? String(r.hours) : "");
        }
      }}
    >
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-3 p-3">
        <div className="text-sm font-semibold">Capacity</div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="cap-points" className="text-xs">Story points</Label>
            <Input id="cap-points" inputMode="decimal" value={points} onChange={(e) => setPoints(e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 20" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cap-hours" className="text-xs">Hours</Label>
            <Input id="cap-hours" inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 60" />
          </div>
        </div>
        {column.kind === "sprint" ? (
          <label className="flex cursor-pointer items-center justify-between gap-2 text-sm">
            <span>
              Only for {column.label}
              <span className="block text-xs text-muted-foreground">Off: their usual capacity for {every}</span>
            </span>
            <Switch checked={sprintOnly} onCheckedChange={setSprintOnly} />
          </label>
        ) : (
          <p className="text-xs text-muted-foreground">Projects without sprints use the same capacity {every}.</p>
        )}
        <p className="text-xs text-muted-foreground">Time off lowers it for the days they&apos;re away.</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
          <PendingButton
            size="sm"
            pending={pending}
            onClick={() => {
              onSave({ points: num(points), hours: num(hours) }, sprintOnly && column.kind === "sprint");
              setOpen(false);
            }}
          >
            Save
          </PendingButton>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Chip({ it, meta, unit, canDrag, onOpen }: { it: ItemRow; meta: ProjectMeta | undefined; unit: WorkloadUnit; canDrag: boolean; onOpen: () => void }) {
  const type = meta?.types.find((t) => t.id === it.type_id);
  const v = unit === "points" ? it.story_points : unit === "hours" ? it.estimate_hours : null;
  const done = it.status_category === "done";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          draggable={canDrag}
          onDragStart={(e) => {
            e.dataTransfer.setData("text/workloop-item", it.id);
            e.dataTransfer.effectAllowed = "move";
          }}
          onClick={onOpen}
          className={cn("flex w-full items-center gap-1.5 rounded-md border bg-background px-1.5 py-1 text-left text-xs shadow-xs hover:border-foreground/30", canDrag && "cursor-grab active:cursor-grabbing", done && "opacity-60")}
          data-chip={it.key}
        >
          <TypeIcon icon={type?.icon} color={type?.color} className="size-3.5" />
          <ItemKey done={done}>{it.key}</ItemKey>
          <span className="min-w-0 flex-1 truncate">{it.title}</span>
          {unit !== "tickets" ? <span className={cn("shrink-0 rounded bg-muted px-1 tabular-nums", v == null && "text-muted-foreground")}>{v == null ? "–" : `${fmtNum(Number(v))}${unit === "hours" ? "h" : ""}`}</span> : null}
        </button>
      </TooltipTrigger>
      <TooltipContent>{it.title}{unit !== "tickets" && v == null ? ` · no ${unit === "points" ? "points" : "hours"} estimate` : ""}</TooltipContent>
    </Tooltip>
  );
}

function TimeOffDialog({
  userId,
  name,
  isMe,
  entries,
  onClose,
  mut,
}: {
  userId: string | null;
  name: string;
  isMe: boolean;
  entries: TimeOff[];
  onClose: () => void;
  mut: ReturnType<typeof useWorkloadMutations>;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const ok = from && to && to >= from;
  return (
    <Dialog open={!!userId} onOpenChange={(o) => !o && (onClose(), setFrom(""), setTo(""), setNote(""))}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isMe ? "Your time off" : `Time off for ${name}`}</DialogTitle>
          <DialogDescription>Days away, like leave, a holiday or sick days. Capacity drops for those days in every project.</DialogDescription>
        </DialogHeader>
        {entries.length ? (
          <ul className="divide-y rounded-md border text-sm">
            {entries.map((t) => (
              <li key={t.id} className="flex items-center gap-2 px-3 py-2">
                <Plane className="size-4 text-muted-foreground" />
                <span className="flex-1">
                  {fmtRange(t)}
                  {t.note ? <span className="text-muted-foreground"> · {t.note}</span> : null}
                </span>
                <Button variant="ghost" size="icon-sm" aria-label={`Remove time off ${fmtRange(t)}`} onClick={() => mut.removeTimeOff.mutate(t.id)}><Trash2 /></Button>
              </li>
            ))}
          </ul>
        ) : null}
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ok || !userId) return;
            mut.addTimeOff.mutate({ user_id: userId, starts_on: from, ends_on: to, note: note.trim() || null }, { onSuccess: () => (setFrom(""), setTo(""), setNote("")) });
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="to-from">Away from</Label>
              <Input id="to-from" type="date" value={from} onChange={(e) => (setFrom(e.target.value), !to && setTo(e.target.value))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="to-to">Until</Label>
              <Input id="to-to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional), like Holiday" maxLength={200} aria-label="Note" />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Done</Button>
            <PendingButton type="submit" disabled={!ok} pending={mut.addTimeOff.isPending}>Add time off</PendingButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { progressColor } from "@/lib/shared/progress-tone";
import { ChevronDown, ChevronRight, Flag } from "lucide-react";
import { ItemKey } from "@/components/common/chips";
import { PriorityIcon, StatusIcon, TypeIcon } from "@/components/common/item-meta";
import { UserAvatar, personColor } from "@/components/common/user-avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { ItemRow, ProjectMeta } from "../types";
import { COLOR_BY, COLS, MONTH, MONTH_YEAR, NO_DATES, PRIORITY_COLOR, SHORT, STATUS_LEGEND, WEEKDAY, barColor, dayDate, fmtRange, span, toDay } from "./model";
import type { ColorBy, Row, TimelineZoom } from "./model";
import { ROW_H } from "./grouping";
import type { Drag } from "./grouping";

/** What the bar colours mean, for the chosen "Colour by". */
export function Legend({ colorBy, items, people }: { colorBy: ColorBy; items: ItemRow[]; people: Map<string, { display_name: string }> }) {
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

export function Scale({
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

export type ColsProps = { visibleCols: typeof COLS; people: Map<string, { display_name: string; avatar_path: string | null; email: string; user_id: string }>; meta: ProjectMeta | undefined };

export function Cells({ item, visibleCols, people, meta }: ColsProps & { item: ItemRow }) {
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

export function GroupRow({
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

export function ItemRowView({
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


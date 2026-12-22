"use client";

import { memo, type ReactNode } from "react";
import { CalendarDays, OctagonAlert } from "lucide-react";
import { DynamicIcon, PriorityIcon, StatusIcon } from "@/components/common/item-meta";
import { UserAvatar } from "@/components/common/user-avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatPlainDate, isOverdue } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { fxRef } from "@/components/feedback/celebrate";
import type { Card, LabelMeta, PersonMini, StatusMeta, TypeMeta } from "./types";

export type CardLookups = {
  types: Map<string, TypeMeta>;
  labels: Map<string, LabelMeta>;
  people: Map<string, PersonMini>;
  statuses: Map<string, StatusMeta>;
};

function Tip({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function PointsChip({ points, className }: { points: number | null; className?: string }) {
  if (points === null || points === undefined) return null;
  return (
    <span className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded-md border bg-muted/60 px-1 text-[11px] font-medium tabular-nums text-muted-foreground", className)} title={`${points} story points`}>
      {points}
    </span>
  );
}

export function DueChip({ due, done, className }: { due: string | null; done: boolean; className?: string }) {
  if (!due) return null;
  const late = isOverdue(due, done);
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1 rounded-md border px-1.5 text-[11px] font-medium",
        late ? "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400" : "bg-muted/60 text-muted-foreground",
        className,
      )}
      title={late ? "Overdue" : "Due date"}
    >
      <CalendarDays className="size-3" />
      {formatPlainDate(due)}
    </span>
  );
}

/** Small progress ring for sub-tasks done / total. */
export function SubtaskRing({ done, total }: { done: number; total: number }) {
  if (!total) return null;
  const r = 5.5;
  const c = 2 * Math.PI * r;
  const p = Math.min(1, done / total);
  return (
    <span className="inline-flex h-5 items-center gap-1 rounded-md border bg-muted/60 px-1.5 text-[11px] font-medium tabular-nums text-muted-foreground" title={`${done} of ${total} sub-tasks done`}>
      <svg viewBox="0 0 14 14" className="size-3 -rotate-90" aria-hidden>
        <circle cx="7" cy="7" r={r} fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
        <circle cx="7" cy="7" r={r} fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray={`${c * p} ${c}`} className={p === 1 ? "text-emerald-500" : "text-primary"} />
      </svg>
      {done}/{total}
    </span>
  );
}

export function LabelDots({ ids, labels, max = 3 }: { ids: string[]; labels: Map<string, LabelMeta>; max?: number }) {
  const list = ids.map((id) => labels.get(id)).filter(Boolean) as LabelMeta[];
  if (!list.length) return null;
  const shown = list.slice(0, max);
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      {shown.map((l) => (
        <span key={l.id} className="inline-flex h-5 max-w-24 items-center gap-1 rounded-full border px-1.5 text-[11px] text-muted-foreground">
          <span className="size-1.5 shrink-0 rounded-full" style={{ background: l.color }} />
          <span className="truncate">{l.name}</span>
        </span>
      ))}
      {list.length > max ? <span className="text-[11px] text-muted-foreground">+{list.length - max}</span> : null}
    </span>
  );
}

/** Board card (Plane-like): key + type, title, then a row of compact properties. */
export const BoardCard = memo(function BoardCard({
  card,
  lookups,
  dragging,
  overlay,
  showStatus,
}: {
  card: Card;
  lookups: CardLookups;
  dragging?: boolean;
  overlay?: boolean;
  showStatus?: boolean;
}) {
  const type = lookups.types.get(card.type_id);
  const person = card.assignee_id ? lookups.people.get(card.assignee_id) : undefined;
  const done = card.category === "done";
  const status = lookups.statuses.get(card.status_id);
  return (
    <div
      ref={overlay ? undefined : fxRef(card.id)}
      className={cn(
        "group/card relative flex flex-col gap-2 rounded-lg border bg-card p-3 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-[box-shadow,border-color,opacity]",
        "hover:border-foreground/15 hover:shadow-md",
        dragging && "opacity-40",
        overlay && "rotate-[1.5deg] cursor-grabbing border-primary/40 shadow-xl ring-1 ring-primary/20",
        card.is_blocked && "border-l-2 border-l-red-500",
      )}
    >
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {showStatus && status ? <StatusIcon category={status.category} color={status.color} className="size-3.5" /> : null}
        <DynamicIcon name={type?.icon} color={type?.color} className="size-3.5" />
        <span className={cn("font-mono text-[11px] tracking-tight", done && "line-through decoration-muted-foreground/50")}>{card.key}</span>
        {card.is_blocked ? (
          <Tip label="Blocked">
            <span className="inline-flex items-center gap-0.5 rounded bg-red-500/10 px-1 text-[10px] font-semibold uppercase text-red-600 dark:text-red-400">
              <OctagonAlert className="size-3" /> Blocked
            </span>
          </Tip>
        ) : null}
        <span className="ml-auto">
          {person ? (
            <Tip label={person.display_name}>
              <span><UserAvatar user={person} size="xs" /></span>
            </Tip>
          ) : (
            <UserAvatar user={null} size="xs" />
          )}
        </span>
      </div>
      <p data-fx-title className={cn("line-clamp-2 text-[13px] font-medium leading-snug text-foreground", done && "text-muted-foreground")}>{card.title}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {card.priority !== "none" ? (
          <span className="inline-flex size-5 items-center justify-center rounded-md border bg-muted/60" title={`Priority: ${card.priority}`}>
            <PriorityIcon priority={card.priority} className="size-3.5" />
          </span>
        ) : null}
        <PointsChip points={card.story_points} />
        <DueChip due={card.due_date} done={done} />
        <SubtaskRing done={card.children_done} total={card.children} />
        <LabelDots ids={card.labels} labels={lookups.labels} max={2} />
      </div>
    </div>
  );
});

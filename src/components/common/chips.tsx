"use client";

import type { ComponentProps, ReactNode } from "react";
import { CalendarDays } from "lucide-react";
import { formatPlainDate, isOverdue } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { PRIORITY_META, PriorityIcon } from "./item-meta";
import type { Enum } from "@/lib/client/types";

/**
 * Compact property chips shared by cards, backlog rows, lists and widgets, so a ticket's
 * points, due date, labels and key look the same everywhere.
 */

export type ChipTone = "default" | "danger" | "warning" | "success" | "primary";

const TONES: Record<ChipTone, string> = {
  default: "bg-muted/60 text-muted-foreground",
  danger: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400",
  warning: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  success: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  primary: "border-primary/25 bg-primary/10 text-primary",
};

/** Base 20px chip. Use `pill` for labels, square corners for properties. */
export function Chip({ tone = "default", pill, className, children, ...rest }: { tone?: ChipTone; pill?: boolean; children?: ReactNode } & ComponentProps<"span">) {
  return (
    <span
      {...rest}
      className={cn(
        "inline-flex h-5 min-w-0 shrink-0 items-center gap-1 border px-1.5 text-[11px] font-medium whitespace-nowrap tabular-nums [&_svg]:size-3 [&_svg]:shrink-0",
        pill ? "rounded-full" : "rounded-md",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Ticket key like APP-12, in the same mono style everywhere. */
export function ItemKey({ children, done, className }: { children: ReactNode; done?: boolean; className?: string }) {
  return (
    <span className={cn("shrink-0 font-mono text-[11px] tracking-tight text-muted-foreground tabular-nums", done && "line-through decoration-muted-foreground/50", className)}>
      {children}
    </span>
  );
}

export function PointsChip({ points, className }: { points: number | null | undefined; className?: string }) {
  if (points === null || points === undefined) return null;
  return (
    <Chip className={cn("min-w-5 justify-center px-1", className)} title={`${points} story points`}>
      {points}
    </Chip>
  );
}

export function DueChip({ due, done, className }: { due: string | null | undefined; done: boolean; className?: string }) {
  if (!due) return null;
  const late = isOverdue(due, done);
  return (
    <Chip tone={late ? "danger" : "default"} className={className} title={late ? "Overdue" : "Due date"}>
      <CalendarDays />
      {formatPlainDate(due)}
    </Chip>
  );
}

/** Priority as a square icon chip; nothing for "none". */
export function PriorityChip({ priority, className }: { priority: Enum<"priority">; className?: string }) {
  if (priority === "none") return null;
  return (
    <Chip className={cn("size-5 justify-center p-0", className)} title={`Priority: ${PRIORITY_META[priority]?.label ?? priority}`}>
      <PriorityIcon priority={priority} className="size-3.5!" />
    </Chip>
  );
}

/** Small progress ring for sub-tasks done / total. */
export function SubtaskRing({ done, total }: { done: number; total: number }) {
  if (!total) return null;
  const r = 5.5;
  const c = 2 * Math.PI * r;
  const p = Math.min(1, done / total);
  return (
    <Chip title={`${done} of ${total} sub-tasks done`}>
      <svg viewBox="0 0 14 14" className="-rotate-90" aria-hidden>
        <circle cx="7" cy="7" r={r} fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
        <circle cx="7" cy="7" r={r} fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray={`${c * p} ${c}`} className={p === 1 ? "text-emerald-500" : "text-primary"} />
      </svg>
      {done}/{total}
    </Chip>
  );
}

export type LabelLike = { id: string; name: string; color: string };

/** A label pill: coloured dot + name. */
export function LabelChip({ label, className }: { label: LabelLike; className?: string }) {
  return (
    <Chip pill className={cn("max-w-28 bg-transparent font-normal text-foreground/80", className)}>
      <span className="size-1.5 shrink-0 rounded-full" style={{ background: label.color }} aria-hidden />
      <span className="truncate">{label.name}</span>
    </Chip>
  );
}

/** Up to `max` label pills and a "+n" overflow count. */
export function LabelChipList({ labels, max = 3, className }: { labels: LabelLike[]; max?: number; className?: string }) {
  if (!labels.length) return null;
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1", className)}>
      {labels.slice(0, max).map((l) => (
        <LabelChip key={l.id} label={l} />
      ))}
      {labels.length > max ? <span className="text-[11px] text-muted-foreground tabular-nums">+{labels.length - max}</span> : null}
    </span>
  );
}

/** Uppercase count badge used next to section titles (e.g. "Backlog 15"). */
export function CountBadge({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-muted px-1.5 text-[11px] font-medium text-muted-foreground tabular-nums", className)}>{children}</span>;
}

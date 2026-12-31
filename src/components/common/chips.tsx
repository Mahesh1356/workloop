"use client";

import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { CalendarDays, Component } from "lucide-react";
import { formatPlainDate, isOverdue } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { PriorityIcon, usePriorityName } from "./item-meta";
import type { Enum } from "@/lib/client/types";

/**
 * Compact property chips shared by cards, backlog rows, lists and widgets, so a ticket's
 * points, due date, labels and key look the same everywhere.
 */

export type ChipTone = "default" | "danger" | "warning" | "success" | "primary" | "tint";

/** Neutral by default; meaning-carrying tones use the soft `.tint` treatment (see globals.css). */
const TONES: Record<ChipTone, string> = {
  default: "border-border/80 bg-muted/50 text-muted-foreground",
  danger: "tint [--tint:var(--destructive)]",
  warning: "tint [--tint:var(--tone-yellow)]",
  success: "tint [--tint:var(--status-done)]",
  primary: "border-foreground/10 bg-foreground/[0.06] text-foreground",
  /** Caller sets --tint (e.g. a label colour) through style. */
  tint: "tint",
};

/** Base 20px chip. Use `pill` for labels, square corners for properties. */
export function Chip({ tone = "default", pill, className, children, ...rest }: { tone?: ChipTone; pill?: boolean; children?: ReactNode } & ComponentProps<"span">) {
  return (
    <span
      {...rest}
      className={cn(
        "inline-flex h-5 min-w-0 shrink-0 items-center gap-1 border px-1.5 text-2xs font-medium whitespace-nowrap tabular-nums [&_svg]:size-3 [&_svg]:shrink-0",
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
    <span className={cn("shrink-0 font-mono text-2xs tracking-tight text-muted-foreground tabular-nums", done && "line-through decoration-muted-foreground/50", className)}>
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
export function PriorityChip({ priority, id, className }: { priority: Enum<"priority">; id?: string | null; className?: string }) {
  const name = usePriorityName(priority, id);
  if (priority === "none") return null;
  return (
    <Chip className={cn("size-5 justify-center border-transparent bg-transparent p-0", className)} title={`Priority: ${name}`}>
      <PriorityIcon priority={priority} id={id} className="size-3.5!" />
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
        <circle cx="7" cy="7" r={r} fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray={`${c * p} ${c}`} className={p === 1 ? "text-status-done" : "text-foreground/70"} />
      </svg>
      {done}/{total}
    </Chip>
  );
}

export type LabelLike = { id: string; name: string; color: string };

/** A label pill: soft tint of the label colour with same-hue text. */
export function LabelChip({ label, className }: { label: LabelLike; className?: string }) {
  return (
    <Chip pill tone="tint" className={cn("max-w-28", className)} style={{ "--tint": label.color } as CSSProperties}>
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
      {labels.length > max ? <span className="text-2xs text-muted-foreground tabular-nums">+{labels.length - max}</span> : null}
    </span>
  );
}

/** Up to `max` components as square grey chips (labels are the round coloured ones). */
export function ComponentChipList({ components, max = 2, className }: { components: { id: string; name: string }[]; max?: number; className?: string }) {
  if (!components.length) return null;
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1", className)}>
      {components.slice(0, max).map((c) => (
        <Chip key={c.id} className="max-w-36" title={`Component: ${c.name}`}>
          <Component aria-hidden />
          <span className="truncate">{c.name}</span>
        </Chip>
      ))}
      {components.length > max ? <span className="text-2xs text-muted-foreground tabular-nums">+{components.length - max}</span> : null}
    </span>
  );
}

/** Uppercase count badge used next to section titles (e.g. "Backlog 15"). */
export function CountBadge({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-muted px-1.5 text-2xs font-medium text-muted-foreground tabular-nums", className)}>{children}</span>;
}

"use client";

import * as Icons from "lucide-react";
import { ChevronDown, ChevronUp, ChevronsUp, Equal, Minus, type LucideIcon } from "lucide-react";
import type * as React from "react";
import { cn } from "@/lib/utils";
import type { Enum } from "@/lib/client/types";
import { usePriorityLook } from "./priorities";

export const PRIORITY_META: Record<Enum<"priority">, { label: string; icon: LucideIcon; className: string }> = {
  urgent: { label: "Urgent", icon: ChevronsUp, className: "text-priority-urgent" },
  high: { label: "High", icon: ChevronUp, className: "text-priority-high" },
  medium: { label: "Medium", icon: Equal, className: "text-priority-medium" },
  low: { label: "Low", icon: ChevronDown, className: "text-priority-low" },
  none: { label: "No priority", icon: Minus, className: "text-muted-foreground" },
};

/**
 * A ticket's priority icon. With `id` (the ticket's priority_id) it shows the project's own
 * name, icon and colour; without it, or while loading, the standard look of the level.
 */
export function PriorityIcon({ priority, id, className }: { priority: Enum<"priority">; id?: string | null; className?: string }) {
  const look = usePriorityLook(id);
  if (look) {
    const I = ((Icons as unknown as Record<string, LucideIcon>)[toPascal(look.icon)] ?? Icons.Circle) as LucideIcon;
    return <I aria-label={look.name} className={cn("size-4 shrink-0", className)} style={{ color: look.color }} />;
  }
  const m = PRIORITY_META[priority] ?? PRIORITY_META.none;
  const I = m.icon;
  return <I aria-label={m.label} className={cn("size-4 shrink-0", m.className, className)} />;
}

/** The name of a ticket's priority: the project's own name when known. */
export function usePriorityName(priority: Enum<"priority">, id?: string | null) {
  const look = usePriorityLook(id);
  return look?.name ?? (PRIORITY_META[priority] ?? PRIORITY_META.none).label;
}

/** Status ring coloured by category, Plane-style. The colour is muted on render (see .status-mark). */
export function StatusIcon({ category, color, className }: { category: Enum<"status_category">; color?: string | null; className?: string }) {
  const c = color ?? (category === "done" ? "var(--status-done)" : category === "in_progress" ? "var(--status-progress)" : "var(--status-todo)");
  return (
    <svg viewBox="0 0 16 16" className={cn("status-mark size-4 shrink-0", className)} style={{ "--tint": c } as React.CSSProperties} aria-hidden>
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.75" strokeDasharray={category === "todo" ? "2.2 1.6" : undefined} />
      {category === "in_progress" ? <path d="M8 4a4 4 0 0 1 0 8z" fill="currentColor" /> : null}
      {category === "done" ? (
        <>
          <circle cx="8" cy="8" r="6" fill="currentColor" />
          <path d="M5.3 8.2l1.8 1.8 3.6-3.8" fill="none" stroke="var(--card)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : null}
    </svg>
  );
}

function toPascal(name: string) {
  return name.replace(/(^|-)([a-z0-9])/g, (_, __, c: string) => c.toUpperCase());
}

/** Lucide icon by kebab-case name (used for ticket types, projects, spaces). */
export function DynamicIcon({ name, className, color }: { name?: string | null; className?: string; color?: string | null }) {
  const I = ((name && (Icons as unknown as Record<string, LucideIcon>)[toPascal(name)]) || Icons.Circle) as LucideIcon;
  return <I className={cn("size-4 shrink-0", className)} style={color ? { color } : undefined} aria-hidden />;
}

/** Ticket type as a small rounded square: muted tint of the type colour with its icon. */
export function TypeIcon({ icon, color, className, title }: { icon?: string | null; color?: string | null; className?: string; title?: string }) {
  return (
    <span
      className={cn("tint-square inline-flex size-4 shrink-0 items-center justify-center rounded-[4px] [&_svg]:size-2.5! [&_svg]:stroke-[2.5]", className)}
      style={color ? ({ "--tint": color } as React.CSSProperties) : undefined}
      title={title}
      aria-hidden
    >
      <DynamicIcon name={icon} className="text-current" />
    </span>
  );
}

/** Colours that mean "no colour picked": shown as the neutral tile. */
const NEUTRAL_PROJECT_COLORS = new Set(["#18181b", "#64748b", "#71717a", "#a1a1aa"]);

export function ProjectIcon({ project, className }: { project: { icon?: string | null; color?: string | null; key: string }; className?: string }) {
  const color = project.color && !NEUTRAL_PROJECT_COLORS.has(project.color.toLowerCase()) ? project.color : null;
  return (
    <span
      className={cn(
        "inline-flex size-5 shrink-0 items-center justify-center rounded-md text-3xs font-semibold",
        color ? "text-white ring-1 ring-inset ring-white/15" : "bg-foreground/[0.08] text-foreground ring-1 ring-foreground/10 ring-inset",
        className,
      )}
      style={color ? { background: color } : undefined}
      aria-hidden
    >
      {project.icon ? <DynamicIcon name={project.icon} className="size-3 text-current" /> : project.key.slice(0, 2)}
    </span>
  );
}

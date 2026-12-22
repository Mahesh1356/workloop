"use client";

import * as Icons from "lucide-react";
import { AlertOctagon, SignalHigh, SignalLow, SignalMedium, Minus, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Enum } from "@/lib/client/types";

export const PRIORITY_META: Record<Enum<"priority">, { label: string; icon: LucideIcon; className: string }> = {
  urgent: { label: "Urgent", icon: AlertOctagon, className: "text-priority-urgent" },
  high: { label: "High", icon: SignalHigh, className: "text-priority-high" },
  medium: { label: "Medium", icon: SignalMedium, className: "text-priority-medium" },
  low: { label: "Low", icon: SignalLow, className: "text-priority-low" },
  none: { label: "No priority", icon: Minus, className: "text-muted-foreground" },
};

export function PriorityIcon({ priority, className }: { priority: Enum<"priority">; className?: string }) {
  const m = PRIORITY_META[priority] ?? PRIORITY_META.none;
  const I = m.icon;
  return <I aria-label={m.label} className={cn("size-4 shrink-0", m.className, className)} />;
}

/** Status ring coloured by category, Plane-style. */
export function StatusIcon({ category, color, className }: { category: Enum<"status_category">; color?: string | null; className?: string }) {
  const c = color ?? (category === "done" ? "#22c55e" : category === "in_progress" ? "#f59e0b" : "#94a3b8");
  return (
    <svg viewBox="0 0 16 16" className={cn("size-4 shrink-0", className)} aria-hidden>
      <circle cx="8" cy="8" r="6" fill="none" stroke={c} strokeWidth="1.75" strokeDasharray={category === "todo" ? "2.2 1.6" : undefined} />
      {category === "in_progress" ? <path d="M8 4a4 4 0 0 1 0 8z" fill={c} /> : null}
      {category === "done" ? (
        <>
          <circle cx="8" cy="8" r="6" fill={c} />
          <path d="M5.3 8.2l1.8 1.8 3.6-3.8" fill="none" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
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

export function ProjectIcon({ project, className }: { project: { icon?: string | null; color?: string | null; key: string }; className?: string }) {
  return (
    <span
      className={cn("inline-flex size-5 shrink-0 items-center justify-center rounded-md text-[10px] font-semibold text-white", className)}
      style={{ background: project.color ?? "#1E2A5A" }}
      aria-hidden
    >
      {project.icon ? <DynamicIcon name={project.icon} className="size-3" /> : project.key.slice(0, 2)}
    </span>
  );
}

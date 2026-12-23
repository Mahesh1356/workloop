"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * One number with a label, used for KPI rows (My work, project overview, dashboard).
 * `alert` tints the card when the number needs attention (overdue, blocked …).
 */
export function StatCard({
  label,
  value,
  icon: I,
  iconClassName,
  hint,
  alert,
  loading,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  icon?: LucideIcon;
  iconClassName?: string;
  hint?: ReactNode;
  alert?: boolean;
  loading?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 rounded-xl border bg-card p-3.5 shadow-(--card-shadow) md:p-4", alert && "border-destructive/25 bg-destructive/[0.03] dark:bg-destructive/[0.06]", className)}>
      <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
        <span className="truncate">{label}</span>
        {I ? <I className={cn("size-4 shrink-0", iconClassName)} aria-hidden /> : null}
      </div>
      {loading ? <Skeleton className="mt-2 h-7 w-14" /> : <div className="mt-1.5 text-2xl leading-8 font-semibold tracking-tight tabular-nums">{value}</div>}
      {hint !== undefined ? <div className="mt-0.5 flex min-h-4 min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

"use client";

import type { CSSProperties, ReactNode } from "react";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

/** Pill colours by meaning. "muted" is the calm default. */
const PILL = {
  muted: "bg-muted text-muted-foreground",
  good: "bg-success/10 text-success",
  warn: "bg-warning/10 text-warning",
  bad: "bg-destructive/10 text-destructive",
} as const;

/**
 * The one tile for "how much of something": a small coloured icon and a name, a pill on the right,
 * the amount big with its limit small, a bar, then a line of detail. Used by Storage, Security and others.
 */
export function MeterCard({
  icon, label, pill, pillTone = "muted", value, of, pct, color, barLabel, children, className, testId,
}: {
  icon: ReactNode;
  label: ReactNode;
  pill?: ReactNode;
  pillTone?: keyof typeof PILL;
  value: ReactNode;
  of?: ReactNode;
  /** 0–100. */
  pct: number;
  /** Bar and icon colour. */
  color: string;
  barLabel: string;
  children?: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-3 rounded-xl border bg-background p-4", className)} data-testid={testId}>
      <div className="flex items-center gap-2 text-ui">
        <span className="tint flex size-7 shrink-0 items-center justify-center rounded-lg [&_svg]:size-3.5" style={{ "--tint": color } as CSSProperties}>{icon}</span>
        <span className="min-w-0 truncate font-medium">{label}</span>
        {pill != null ? <span className={cn("ml-auto shrink-0 rounded-md px-1.5 py-0.5 text-2xs font-medium tabular-nums", PILL[pillTone])}>{pill}</span> : null}
      </div>
      <p className="tabular-nums">
        <span className="text-2xl font-semibold tracking-tight">{value}</span>
        {of != null ? <span className="ml-1 text-sm text-muted-foreground">{of}</span> : null}
      </p>
      <Progress aria-label={barLabel} value={pct} color={color} />
      {children}
    </div>
  );
}

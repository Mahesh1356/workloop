"use client";

import { cn } from "@/lib/utils";

export type FilterMode = "basic" | "wql";

/** Basic filters or a WQL query, like Jira's "Basic | JQL" switch. */
export function WqlModeToggle({ mode, onChange, className }: { mode: FilterMode; onChange: (m: FilterMode) => void; className?: string }) {
  return (
    <div role="radiogroup" aria-label="Filter with" className={cn("inline-flex h-8 shrink-0 items-center rounded-lg bg-muted p-0.5 text-sm", className)} data-testid="wql-mode">
      {(["basic", "wql"] as const).map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={mode === m}
          onClick={() => onChange(m)}
          className={cn(
            "h-full rounded-md px-2.5 font-medium transition-colors",
            mode === m ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {m === "basic" ? "Basic" : "WQL"}
        </button>
      ))}
    </div>
  );
}

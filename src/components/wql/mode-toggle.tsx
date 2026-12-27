"use client";

import { cn } from "@/lib/utils";

export type FilterMode = "basic" | "wql";

/** Basic filters or a WQL query, like Jira's "Basic | JQL" switch. */
export function WqlModeToggle({ mode, onChange, className }: { mode: FilterMode; onChange: (m: FilterMode) => void; className?: string }) {
  return (
    <div role="radiogroup" aria-label="Filter with" className={cn("seg", className)} data-testid="wql-mode">
      {(["basic", "wql"] as const).map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={mode === m}
          onClick={() => onChange(m)}
          className="seg-item"
        >
          {m === "basic" ? "Basic" : "WQL"}
        </button>
      ))}
    </div>
  );
}

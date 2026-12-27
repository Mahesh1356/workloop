"use client";

import * as React from "react";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The button that opens a searchable list (people, projects, time zones…),
 * drawn exactly like the standard dropdown (`SelectTrigger`), so every
 * "pick one" field in the app looks the same. Use it as `PopoverTrigger asChild`.
 */
export const PickerTrigger = React.forwardRef<HTMLButtonElement, React.ComponentProps<"button"> & { size?: "sm" | "default"; placeholder?: boolean }>(
  function PickerTrigger({ className, children, size = "default", placeholder, ...props }, ref) {
    return (
      <button
        ref={ref}
        type="button"
        role="combobox"
        aria-expanded={false}
        aria-controls={undefined}
        data-slot="picker-trigger"
        data-size={size}
        className={cn(
          "flex w-full min-w-0 items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-[size=default]:h-9 data-[size=sm]:h-8 dark:bg-input/30 dark:hover:bg-input/50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
          placeholder && "text-muted-foreground",
          className,
        )}
        {...props}
      >
        <span className="flex min-w-0 items-center gap-2 truncate">{children}</span>
        <ChevronDownIcon className="size-4 text-muted-foreground opacity-50" />
      </button>
    );
  },
);

/** The ✓ at the right of the chosen item in a searchable list, placed like the standard dropdown's. */
export function PickerCheck({ on, className }: { on: boolean; className?: string }) {
  return <CheckIcon aria-hidden className={cn("ml-auto size-4 shrink-0", on ? "opacity-100" : "opacity-0", className)} />;
}

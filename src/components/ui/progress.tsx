"use client"

import * as React from "react"
import { Progress as ProgressPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

function Progress({
  className,
  value,
  color,
  style,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & {
  /** Bar colour, e.g. from progressColor(); the track is the same colour, faint. */
  color?: string
}) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      // A progress bar needs a name for screen readers; callers can pass a better one.
      aria-label={props["aria-label"] ?? (props["aria-labelledby"] ? undefined : `${Math.round(value ?? 0)}% done`)}
      className={cn(
        "bg-primary/20 relative h-2 w-full overflow-hidden rounded-full",
        className
      )}
      {...props}
      style={color ? { backgroundColor: `color-mix(in oklab, ${color} 18%, transparent)`, ...style } : style}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className="bg-primary h-full w-full flex-1 transition-all"
        style={{ transform: `translateX(-${100 - (value || 0)}%)`, ...(color ? { backgroundColor: color } : null) }}
      />
    </ProgressPrimitive.Root>
  )
}

export { Progress }

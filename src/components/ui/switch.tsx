"use client"

import * as React from "react"
import { Loader2Icon } from "lucide-react"
import { Switch as SwitchPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

/**
 * An on/off switch. While its change is saving (`pending`, or `aria-busy` from the
 * caller), it can't be pressed again and a small spinner turns inside the knob.
 */
function Switch({
  className,
  pending,
  disabled,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root> & { pending?: boolean }) {
  const busyAttr = props["aria-busy"]
  const busy = pending || busyAttr === true || busyAttr === "true"
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-pending={busy ? "" : undefined}
      disabled={disabled || busy}
      {...props}
      aria-busy={busy || undefined}
      className={cn(
        "peer data-[state=checked]:bg-primary data-[state=unchecked]:bg-input focus-visible:border-ring focus-visible:ring-ring/50 dark:data-[state=unchecked]:bg-input/80 inline-flex h-[1.15rem] w-8 shrink-0 items-center rounded-full border border-transparent shadow-xs transition-all outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 data-[pending]:cursor-progress data-[pending]:disabled:opacity-100",
        className
      )}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          "bg-background dark:data-[state=unchecked]:bg-foreground dark:data-[state=checked]:bg-primary-foreground pointer-events-none flex size-4 items-center justify-center rounded-full ring-0 transition-transform data-[state=checked]:translate-x-[calc(100%-2px)] data-[state=unchecked]:translate-x-0"
        )}
      >
        {busy ? (
          <Loader2Icon aria-hidden="true" data-slot="switch-spinner" className="size-3 animate-spin text-foreground/70" />
        ) : null}
      </SwitchPrimitive.Thumb>
    </SwitchPrimitive.Root>
  )
}

export { Switch }

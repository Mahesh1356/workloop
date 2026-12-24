import { cn } from "@/lib/utils"

/**
 * Loading placeholder with a soft light that sweeps across it (the "shimmer").
 * The look lives in globals.css (`.skeleton`); with reduced motion it stays still.
 */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn("skeleton rounded-md", className)}
      {...props}
    />
  )
}

export { Skeleton }

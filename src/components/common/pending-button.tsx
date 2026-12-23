"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

type Props = React.ComponentProps<typeof Button> & {
  /** The request this button started is running: show a spinner and block clicks. */
  pending?: boolean;
};

/**
 * Button that shows it is working. While `pending`, its leading icon is swapped
 * for a spinner (or a spinner is added before the label) and it is disabled.
 * The label stays the same, so tests and screen readers still find it by name.
 */
export function PendingButton({ pending = false, disabled, className, children, asChild, ...props }: Props) {
  return (
    <Button
      {...props}
      asChild={asChild}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      data-pending={pending ? "" : undefined}
      className={cn(pending && "[&>svg:not([data-slot=spinner])]:hidden", className)}
    >
      {asChild ? (
        children
      ) : (
        <>
          {pending && <ButtonSpinner />}
          {children}
        </>
      )}
    </Button>
  );
}

/** A spinner for inside a button (hidden from the accessible name). */
export function ButtonSpinner({ className }: { className?: string }) {
  return <Spinner aria-hidden="true" role="presentation" aria-label={undefined} className={className} />;
}

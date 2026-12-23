"use client";

import * as React from "react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

/**
 * Pending state for the thing being acted on (a row, card, chip or field) while
 * its change is being saved. Use either the props/class helpers or <Pending>.
 *
 *   <tr {...pendingProps(saving)} className={cn("...", pendingClass(saving))}>
 *   <PendingDot show={saving} />
 */
export function pendingClass(pending: boolean | undefined) {
  return cn("transition-opacity duration-150", pending && "opacity-60 cursor-progress");
}

export function pendingProps(pending: boolean | undefined): { "aria-busy"?: true; "data-pending"?: "" } {
  return pending ? { "aria-busy": true, "data-pending": "" } : {};
}

/**
 * Small spinner that marks one row/card/field as saving. Renders nothing when not shown.
 * It adds no text (so labels and accessible names stay the same); pair it with
 * pendingProps() (aria-busy) on the element being saved.
 */
export function PendingDot({ show, className }: { show: boolean | undefined; className?: string }) {
  if (!show) return null;
  return (
    <span data-slot="pending-dot" className={cn("inline-flex shrink-0 items-center text-muted-foreground", className)} title="Saving…">
      <Spinner aria-hidden="true" role="presentation" aria-label={undefined} className="size-3" />
    </span>
  );
}

/** Wrapper that dims its content and shows a small spinner in the corner while pending. */
export function Pending({
  pending,
  className,
  children,
  as: Comp = "div",
  ...rest
}: { pending: boolean | undefined; as?: "div" | "span" | "li" } & React.HTMLAttributes<HTMLElement>) {
  return (
    <Comp {...rest} {...pendingProps(pending)} className={cn("relative", pendingClass(pending), className)}>
      {children}
      {pending && (
        <span className="pointer-events-none absolute right-1.5 top-1.5">
          <PendingDot show />
        </span>
      )}
    </Comp>
  );
}

/**
 * Track several running actions by key (e.g. which row is being saved).
 *
 *   const busy = usePendingSet<string>();
 *   onClick={() => busy.run(row.id, () => save(row))}   ...   pending={busy.has(row.id)}
 */
export function usePendingSet<K = string>() {
  const [keys, setKeys] = React.useState<ReadonlySet<K>>(() => new Set());
  const run = React.useCallback(async <T,>(key: K, fn: () => Promise<T>): Promise<T> => {
    setKeys((s) => new Set(s).add(key));
    try {
      return await fn();
    } finally {
      setKeys((s) => {
        const n = new Set(s);
        n.delete(key);
        return n;
      });
    }
  }, []);
  const has = React.useCallback((key: K) => keys.has(key), [keys]);
  return { has, run, size: keys.size };
}

/**
 * Wrap an async handler so the caller knows when it runs.
 *
 *   const save = useAsyncAction(async () => { ... });
 *   <PendingButton pending={save.pending} onClick={save.run}>Save</PendingButton>
 */
export function useAsyncAction<A extends unknown[], T>(fn: (...args: A) => Promise<T>) {
  const [pending, setPending] = React.useState(false);
  const ref = React.useRef(fn);
  React.useEffect(() => {
    ref.current = fn;
  });
  const run = React.useCallback(async (...args: A): Promise<T | undefined> => {
    setPending(true);
    try {
      return await ref.current(...args);
    } catch {
      return undefined; // the handler toasts its own error
    } finally {
      setPending(false);
    }
  }, []);
  return { run, pending };
}

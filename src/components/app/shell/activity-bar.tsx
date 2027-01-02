"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { subscribeWrites, writesInFlight } from "@/lib/client/api";

/** How long an action may take before the bar shows, so quick ones don't flash it. */
const SHOW_AFTER_MS = 200;

/**
 * A thin moving line along the top of the window while an action the person took is
 * still being saved (any create, change, move or delete). Buttons and rows show their own
 * spinners too; this makes sure nothing is ever silently "working" in the background.
 */
export function ActivityBar() {
  const busy = useSyncExternalStore(subscribeWrites, () => writesInFlight() > 0, () => false);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!busy) {
      const t = setTimeout(() => setShown(false), 0);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setShown(true), SHOW_AFTER_MS);
    return () => clearTimeout(t);
  }, [busy]);
  return (
    <div
      role="progressbar"
      aria-label="Saving"
      aria-hidden={!shown}
      data-testid="activity-bar"
      data-active={shown ? "" : undefined}
      className="wl-activity pointer-events-none fixed inset-x-0 top-0 z-[200] h-0.5 overflow-hidden opacity-0 transition-opacity duration-200 data-[active]:opacity-100"
    >
      <span className="wl-activity-run absolute inset-y-0 w-1/3 rounded-full bg-primary" />
    </div>
  );
}

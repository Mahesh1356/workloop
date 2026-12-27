"use client";

import { useSyncExternalStore } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { InboxView } from "./inbox-view";

/* One side panel for the whole app; anything can open it (the bell, My work, ⌘K). */
let isOpen = false;
const subs = new Set<() => void>();
function set(v: boolean) {
  isOpen = v;
  subs.forEach((f) => f());
}
export const inboxPanel = { open: () => set(true), close: () => set(false) };

/** Your notifications in a side panel, opened from the bell's "See all". */
export function InboxPanel() {
  const open = useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => isOpen,
    () => false,
  );
  return (
    <Sheet open={open} onOpenChange={set}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md" data-testid="inbox-panel">
        <SheetTitle className="sr-only">Notifications</SheetTitle>
        <SheetDescription className="sr-only">Your notifications</SheetDescription>
        <div className="flex min-h-0 flex-1 flex-col">
          <InboxView inPanel onNavigate={inboxPanel.close} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

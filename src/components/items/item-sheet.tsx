"use client";

import { createContext, Suspense, useCallback, useContext, useMemo, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { ConflictDialogHost } from "./conflict";
import { ItemDetailView } from "./item-detail";

/**
 * Global ticket side sheet. Any screen opens a ticket with
 * useItemSheet().open("WL", 12); the current page stays behind it and the URL
 * gets ?item=WL-12, so the open ticket is shareable and survives a reload.
 * On phones the sheet is full screen.
 */
type Ctx = { open: (projectKey: string, number: number) => void; close: () => void };
const ItemSheetContext = createContext<Ctx>({ open: () => {}, close: () => {} });

const ITEM_PARAM = "item";

function withItem(search: string, value: string | null) {
  const sp = new URLSearchParams(search);
  if (value) sp.set(ITEM_PARAM, value);
  else sp.delete(ITEM_PARAM);
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export function ItemSheetProvider({ children }: { children: ReactNode }) {
  const open = useCallback(
    (projectKey: string, number: number) => {
      // The browser's own history, not the router: the panel opens at once (it shows a shimmer
      // while the ticket loads) instead of waiting for a server round trip. Next.js keeps
      // useSearchParams in step with pushState/replaceState.
      window.history.pushState(null, "", `${window.location.pathname}${withItem(window.location.search, `${projectKey.toUpperCase()}-${number}`)}`);
    },
    [],
  );
  const close = useCallback(() => {
    window.history.replaceState(null, "", `${window.location.pathname}${withItem(window.location.search, null)}`);
  }, []);
  const value = useMemo(() => ({ open, close }), [open, close]);
  return (
    <ItemSheetContext.Provider value={value}>
      {children}
      <Suspense fallback={null}>
        <SheetFromUrl open={open} close={close} />
      </Suspense>
      <ConflictDialogHost />
    </ItemSheetContext.Provider>
  );
}

export function useItemSheet() {
  return useContext(ItemSheetContext);
}

function SheetFromUrl({ open, close }: Ctx) {
  const sp = useSearchParams();
  const raw = sp.get(ITEM_PARAM);
  const m = raw ? /^([A-Za-z][A-Za-z0-9]{1,5})-(\d{1,9})$/.exec(raw) : null;
  const key = m ? m[1]!.toUpperCase() : null;
  const number = m ? Number(m[2]) : null;
  return (
    <Sheet open={!!key} onOpenChange={(o) => !o && close()}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="w-full max-w-none gap-0 p-0 sm:max-w-[min(1080px,94vw)] sm:rounded-l-xl"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <SheetTitle className="sr-only">{raw ?? "Ticket"}</SheetTitle>
        <SheetDescription className="sr-only">Ticket details</SheetDescription>
        {key && number ? <ItemDetailView key={`${key}-${number}`} projectKey={key} number={number} mode="sheet" onClose={close} onOpen={open} /> : null}
      </SheetContent>
    </Sheet>
  );
}

"use client";

import { createContext, useContext, type ReactNode } from "react";

/**
 * Global ticket side sheet. Any screen opens a ticket with
 * useItemSheet().open("WL", 12); the board stays visible behind it.
 * Placeholder: replaced by the ticket detail implementation.
 */
type Ctx = { open: (projectKey: string, number: number) => void; close: () => void };
const ItemSheetContext = createContext<Ctx>({ open: () => {}, close: () => {} });

export function ItemSheetProvider({ children }: { children: ReactNode }) {
  return <ItemSheetContext.Provider value={{ open: (k, n) => { window.location.href = `/p/${k}/items/${n}`; }, close: () => {} }}>{children}</ItemSheetContext.Provider>;
}

export function useItemSheet() {
  return useContext(ItemSheetContext);
}

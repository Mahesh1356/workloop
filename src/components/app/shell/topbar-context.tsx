"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Crumb = { label: string; href?: string };
type Ctx = { crumbs: Crumb[]; setCrumbs: (c: Crumb[]) => void; actions: ReactNode; setActions: (a: ReactNode) => void };

const TopbarContext = createContext<Ctx | null>(null);

export function TopbarProvider({ children }: { children: ReactNode }) {
  const [crumbs, setCrumbs] = useState<Crumb[]>([]);
  const [actions, setActions] = useState<ReactNode>(null);
  return <TopbarContext.Provider value={{ crumbs, setCrumbs, actions, setActions }}>{children}</TopbarContext.Provider>;
}

export function useTopbar() {
  const c = useContext(TopbarContext);
  if (!c) throw new Error("useTopbar outside TopbarProvider");
  return c;
}

/** Pages call this to set the breadcrumb shown in the top bar. */
export function useCrumbs(crumbs: Crumb[]) {
  const { setCrumbs } = useTopbar();
  const key = JSON.stringify(crumbs);
  useEffect(() => {
    setCrumbs(JSON.parse(key));
  }, [key, setCrumbs]);
}

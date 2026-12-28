"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { Crumb } from "./topbar-context";

/**
 * WL-48: the browser tab title. Most specific first, the workspace name last:
 *   "Board · Customer Portal · Seozial", "CPORT-12 Fix login · Customer Portal · Seozial".
 * Pages get a title from their breadcrumb; a page or panel can set its own with usePageTitle
 * (the last one set wins, so an open ticket panel names the tab until it closes).
 * The favicon and the meta tags stay Workloop's (app/layout.tsx).
 */
type Entry = { id: string; parts: string[] };
type Ctx = { push: (e: Entry) => void; remove: (id: string) => void };
const PageTitleContext = createContext<Ctx | null>(null);

/** Section names that only repeat what the next part already says. */
const ROOTS = new Set(["Projects", "Docs"]);

/** A title from a breadcrumb: the last part first, then its parents, skipping roots and "Overview". */
export function titleFromCrumbs(crumbs: Crumb[]): string[] {
  const labels = crumbs.map((c) => c.label).filter((l, i, all) => !(ROOTS.has(l) && i < all.length - 1) && l !== "Overview");
  // Docs: the page, then its space (not every parent page).
  if (crumbs[0]?.label === "Docs" && labels.length > 2) return [labels[labels.length - 1], labels[0]];
  return labels.reverse();
}

/** The full tab title. */
export function formatTitle(parts: string[], workspace: string | null | undefined): string {
  const name = workspace?.trim() || "Workloop";
  const seen = new Set<string>();
  const clean = parts.map((p) => p.trim()).filter((p) => p && p !== name && !seen.has(p) && seen.add(p));
  return [...clean, name].join(" · ");
}

export function PageTitleProvider({ crumbs, workspace, children }: { crumbs: Crumb[]; workspace: string | null | undefined; children: ReactNode }) {
  const [stack, setStack] = useState<Entry[]>([]);
  const pathname = usePathname();
  const own = stack.length ? stack[stack.length - 1].parts : titleFromCrumbs(crumbs);
  const title = formatTitle(own, workspace);
  const wanted = useRef(title);
  useEffect(() => {
    wanted.current = title;
    document.title = title;
  }, [title, pathname]);
  // Next.js writes the default title ("Workloop", from app/layout.tsx metadata) back into <head>
  // after each in-app navigation, after this effect ran. Put ours back whenever that happens.
  useEffect(() => {
    const fix = () => {
      if (document.title !== wanted.current) document.title = wanted.current;
    };
    const observer = new MutationObserver(fix);
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => observer.disconnect();
  }, []);
  return (
    <PageTitleContext.Provider
      value={{
        push: (e) => setStack((s) => [...s.filter((x) => x.id !== e.id), e]),
        remove: (id) => setStack((s) => s.filter((x) => x.id !== id)),
      }}
    >
      {children}
    </PageTitleContext.Provider>
  );
}

/** Name the tab after this page or panel while it's shown (null = use the breadcrumb). */
export function usePageTitle(parts: (string | null | undefined)[] | null) {
  const ctx = useContext(PageTitleContext);
  const id = useId();
  const key = parts ? JSON.stringify(parts.filter(Boolean)) : null;
  useEffect(() => {
    if (!ctx || key === null) return;
    ctx.push({ id, parts: JSON.parse(key) });
    return () => ctx.remove(id);
    // ctx functions are recreated each render; the id and key are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, key]);
}

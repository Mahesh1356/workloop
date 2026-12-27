"use client";

import { useSyncExternalStore } from "react";
import { LayoutGrid, List } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export type ListView = "list" | "grid";

const event = (page: string) => `wl:${page}:view`;
const storageKey = (page: string) => `wl:${page}:view`;

/**
 * Whether a main page (Projects, Docs, Forms) shows a list or cards. A list is
 * the default; each person's choice is kept in this browser, per page.
 */
export function useViewPref(page: string, fallback: ListView = "list"): [ListView, (v: ListView) => void] {
  const view = useSyncExternalStore(
    (cb) => {
      window.addEventListener("storage", cb);
      window.addEventListener(event(page), cb);
      return () => {
        window.removeEventListener("storage", cb);
        window.removeEventListener(event(page), cb);
      };
    },
    () => {
      const v = localStorage.getItem(storageKey(page));
      return v === "grid" || v === "list" ? v : fallback;
    },
    () => fallback,
  );
  const set = (v: ListView) => {
    localStorage.setItem(storageKey(page), v);
    window.dispatchEvent(new Event(event(page)));
  };
  return [view, set];
}

/** The List / Grid switch shown at the top of a main page. */
export function ViewToggle({ value, onChange, className }: { value: ListView; onChange: (v: ListView) => void; className?: string }) {
  return (
    <ToggleGroup className={className} type="single" size="sm" variant="outline" value={value} onValueChange={(v) => v && onChange(v as ListView)} aria-label="Layout">
      <ToggleGroupItem value="list" aria-label="List"><List /></ToggleGroupItem>
      <ToggleGroupItem value="grid" aria-label="Grid"><LayoutGrid /></ToggleGroupItem>
    </ToggleGroup>
  );
}

"use client";

import { useEffect, useRef } from "react";

/**
 * For a tab row that scrolls sideways (phones): when the page changes, scroll the row so the
 * tab marked aria-current="page" is in view. Only the row scrolls, never the page.
 */
export function useActiveTabInView<T extends HTMLElement>(dep: unknown) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const row = ref.current;
    const tab = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row || !tab || row.scrollWidth <= row.clientWidth) return;
    const r = row.getBoundingClientRect();
    const t = tab.getBoundingClientRect();
    if (t.left >= r.left && t.right <= r.right) return;
    row.scrollLeft += t.left - r.left - (r.width - t.width) / 2;
  }, [dep]);
  return ref;
}

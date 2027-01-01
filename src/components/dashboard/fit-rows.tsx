"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** How many rows a list widget asks the server for, so a tall card has enough to fill it. */
export const FIT_FETCH = 50;

/**
 * A list that shows as many whole rows as fit its card. On its own the card is as tall as
 * `base` rows (as before); when the card is taller, because it lines up with a taller card
 * beside it or its height was set in Customise, more rows show, and never a half-cut one.
 * Mark each row with `data-fit-row`. `after` gets the number shown, for a Show all line.
 */
export function FitRows<T>({ items, base, children, after }: {
  items: readonly T[];
  base: number;
  children: (shown: readonly T[]) => ReactNode;
  after?: (shown: number) => ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(Math.min(base, items.length));
  const [size, setSize] = useState({ row: 37, head: 0 });
  const natural = Math.min(base, items.length);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rows = el.querySelectorAll<HTMLElement>("[data-fit-row]");
        if (!rows.length) return;
        // The second row includes the divider line between rows, so it's the true step.
        const row = (rows[1] ?? rows[0]).getBoundingClientRect().height;
        const head = rows[0].getBoundingClientRect().top - el.getBoundingClientRect().top;
        if (row <= 0) return;
        setSize((s) => (Math.abs(s.row - row) < 0.5 && Math.abs(s.head - head) < 0.5 ? s : { row, head }));
        const fit = Math.max(1, Math.floor((el.clientHeight - head + 1) / row));
        setShown(Math.min(items.length, fit));
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const mo = new MutationObserver(measure);
    mo.observe(el, { childList: true, subtree: true });
    return () => { cancelAnimationFrame(frame); ro.disconnect(); mo.disconnect(); };
  }, [items.length]);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={ref} className="wl-fit-rows min-h-0 overflow-hidden" style={{ flex: "1 1 0px", minHeight: Math.ceil(size.head + natural * size.row) }}>
        {children(items.slice(0, Math.max(1, shown)))}
      </div>
      {after?.(Math.min(items.length, Math.max(1, shown)))}
    </div>
  );
}

/**
 * The same for a list whose rows aren't one flat array (groups with headings, cards in a
 * grid): it shows the rows marked `data-fit-row` that fit whole and hides the rest. On its
 * own it is as tall as its first `base` rows. Rows marked `data-fit-extra` (a group heading,
 * a Show all button) are hidden with the rows but not counted. `after` gets how many rows
 * are hidden.
 */
export function ClipRows({ base, children, after, className }: { base: number; children: ReactNode; after?: (hidden: number) => ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        mo.disconnect();
        const rows = [...el.querySelectorAll<HTMLElement>("[data-fit-row]")];
        for (const r of rows) r.removeAttribute("data-fit-clipped");
        const top = el.getBoundingClientRect().top;
        const bottoms = rows.map((r) => r.getBoundingClientRect().bottom - top);
        const counted = rows.map((r, i) => ({ r, i })).filter(({ r }) => !r.hasAttribute("data-fit-extra"));
        // On its own: as tall as the first `base` rows (or all of them).
        const last = counted[Math.min(base, counted.length) - 1];
        el.style.minHeight = last ? `${Math.ceil(bottoms[last.i])}px` : "";
        const room = el.clientHeight + 1;
        let cut = rows.findIndex((_, i) => bottoms[i] > room);
        // Keep at least one counted row, and never end on a heading with nothing under it.
        if (cut >= 0) {
          const firstCounted = counted[0]?.i ?? 0;
          if (cut <= firstCounted) cut = firstCounted + 1;
          while (cut > 0 && rows[cut - 1].hasAttribute("data-fit-extra") && cut - 1 > firstCounted) cut--;
          for (let i = cut; i < rows.length; i++) rows[i].setAttribute("data-fit-clipped", "");
        }
        setHidden(cut < 0 ? 0 : counted.filter(({ i }) => i >= cut).length);
        mo.observe(el, { childList: true, subtree: true });
      });
    };
    const ro = new ResizeObserver(measure);
    const mo = new MutationObserver(measure);
    measure();
    ro.observe(el);
    mo.observe(el, { childList: true, subtree: true });
    return () => { cancelAnimationFrame(frame); ro.disconnect(); mo.disconnect(); };
  }, [base]);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={ref} className={`wl-fit-rows min-h-0 overflow-hidden ${className ?? ""}`} style={{ flex: "1 1 0px" }}>
        {children}
      </div>
      {after?.(hidden)}
    </div>
  );
}

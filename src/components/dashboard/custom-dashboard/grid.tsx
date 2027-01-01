"use client";

import { createContext, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import ReactGridLayout, { useContainerWidth, type Layout } from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import { Filter, GripVertical, LayoutGrid, Lock, Maximize2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { FilterBar, conditionText } from "@/components/analytics/filter-bar";
import { useAnalyticsOptions } from "@/components/analytics/hooks";
import { cn } from "@/lib/utils";
import { formatPlainDate } from "@/lib/shared/dates";
import { mergeFilters, rangeLabel, type AnalyticsFilter } from "@/lib/shared/analytics-filter";
import { DASHBOARD_KINDS, GRID, GRID_MEDIUM, MAX_WIDGETS, WIDGETS, WIDGET_SIZES, arrangeGrid, canUseWidget, isPageCard, newWidgetId, rowsFor, sizeForCols, widgetDef, type DashboardWidget, type WidgetDef, type WidgetKind, type WidgetSize } from "@/lib/shared/dashboard-widgets";
import { WqlWidgetMenu } from "@/components/wql/wql-widget";
import { WqlChartMenu } from "@/components/wql/wql-chart";
import { WqlCompareMenu, WqlTableMenu } from "@/components/wql/wql-compare-table";
import { CHART_TEMPLATES } from "@/lib/shared/wql/group";
import { Widget } from "../widgets";
import { useWidgetPerms } from "./main";
import { GroupMenu, WidgetBody } from "./widgets";

/** What the grid needs: a dashboard, or a project overview with a project filter. */
export type Board = { filter: AnalyticsFilter; widgets: DashboardWidget[] };

/** Draws widgets that aren't dashboard widgets (the project overview cards). */
export const ExtraWidgets = createContext<((w: DashboardWidget) => ReactNode) | null>(null);

export function AddWidget({ dash, onAdd, kinds = DASHBOARD_KINDS, where = "dashboard", allowed: allow }: {
  dash: Board; onAdd: (w: DashboardWidget) => void; kinds?: readonly string[]; where?: "dashboard" | "overview" | "page";
  /** Override who may add a kind (the overview needs dashboard access for the chart widgets). */
  allowed?: (kind: string) => boolean;
}) {
  const [open, setOpen] = useState(false);
  const perms = useWidgetPerms();
  const full = dash.widgets.length >= MAX_WIDGETS;
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}><Plus /> Add widget</Button>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle>Add a widget</SheetTitle>
          <SheetDescription>
            Add the same widget more than once to compare, for example one per team, with a filter on each.
          </SheetDescription>
        </SheetHeader>
        <ul className="divide-y">
          {(WIDGETS as readonly WidgetDef[]).filter((w) => kinds.includes(w.kind)).map((w) => {
            const allowed = canUseWidget(w.kind, perms) && (allow ? allow(w.kind) : true);
            const count = dash.widgets.filter((x) => x.kind === w.kind).length;
            return (
              <li key={w.kind} className="flex items-start gap-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    {w.label}
                    {count ? <Badge variant="secondary" className="text-2xs">On this {where}{count > 1 ? ` ×${count}` : ""}</Badge> : null}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{w.description}</p>
                  {!allowed && w.needs ? <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground"><Lock className="size-3" /> {w.needs}</p> : null}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!allowed || full}
                  aria-label={`Add ${w.label}`}
                  onClick={() => {
                    onAdd({ id: newWidgetId(), kind: w.kind as WidgetKind, size: w.defaultSize });
                    setOpen(false);
                  }}
                >
                  <Plus /> Add
                </Button>
              </li>
            );
          })}
        </ul>
        {kinds.includes("wql_chart") && canUseWidget("wql_chart", perms) ? (
          <div className="border-t">
            <p className="px-5 pt-4 text-xs font-medium tracking-wide text-muted-foreground uppercase">Ready-made graphs, comparisons and tables</p>
            <ul className="divide-y">
              {CHART_TEMPLATES.map((t) => (
                <li key={t.key} className="flex items-start gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{t.title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{t.description}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={full}
                    aria-label={`Add ${t.title}`}
                    onClick={() => {
                      const kind = t.kind ?? "wql_chart";
                      const clean = Object.fromEntries(Object.entries({ title: t.title, wql: t.wql, wql2: t.wql2, label: t.label, label2: t.label2, columns: t.columns, split: t.split, measure: t.measure, chart: t.chart, by: kind === "wql_compare" && t.chart === "number" ? undefined : t.group }).filter(([, v]) => v !== undefined));
                      onAdd({ id: newWidgetId(), kind, size: kind === "wql_table" ? "l" : t.chart === "number" && kind === "wql_chart" ? "s" : "m", ...clean } as DashboardWidget);
                      setOpen(false);
                    }}
                  >
                    <Plus /> Add
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {full ? <p className="px-5 py-3 text-xs text-muted-foreground">A {where} holds up to {MAX_WIDGETS} widgets. Remove one to add another.</p> : null}
      </SheetContent>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ the grid */

/**
 * The dashboard as a free grid (react-grid-layout): cards of any width and height, like a
 * photo grid. In Customise, drag a card by its handle and pull its edges to resize; each
 * card's place is saved with it. Phones show one column in the same order.
 */
export function WidgetGrid({ dash, editing, onWidgets, onEdit, canEdit, emptyText }: {
  dash: Board; editing: boolean; onWidgets: (w: DashboardWidget[]) => void; onEdit: () => void; canEdit: boolean; emptyText?: string;
}) {
  const { width, containerRef, mounted } = useContainerWidth();
  // Show a drop or resize at once, before the save comes back. A fresh list from the server replaces it.
  const [pending, setPending] = useState<{ base: DashboardWidget[]; list: DashboardWidget[] } | null>(null);
  const widgets = pending && pending.base === dash.widgets ? pending.list : dash.widgets;
  // How tall each card's content is, in pixels, as drawn. Cards without a height set by hand
  // follow it, so a card is never cut off and never has empty space at the bottom.
  const [measured, setMeasured] = useState<ReadonlyMap<string, number>>(() => new Map());
  const onMeasure = useCallback((id: string, px: number) => {
    setMeasured((m) => (m.get(id) != null && rowsFor(m.get(id)!) === rowsFor(px) ? m : new Map(m).set(id, px)));
  }, []);
  // The classic breakpoint is the screen width (as on main), not the width of the dashboard.
  const medium = mounted && typeof window !== "undefined" && window.innerWidth < GRID_MEDIUM;
  const places = useMemo(() => arrangeGrid(widgets, measured, { medium }), [widgets, measured, medium]);
  const layout: Layout = useMemo(
    () =>
      widgets.map((w) => {
        const p = places.get(w.id)!;
        const def = widgetDef(w.kind);
        const minCols = Math.min(...((def?.sizes ?? ["m"]) as readonly WidgetSize[]).map((sz) => ({ s: 3, m: 6, l: 9, xl: 12 })[sz]));
        return { i: w.id, ...p, minW: Math.max(2, Math.min(minCols, 3)), minH: 20 };
      }),
    [widgets, places],
  );
  // After a drag or a resize: keep every card's columns and order; a card whose height was
  // pulled gets that height, the rest keep following their content.
  const save = (next: Layout, resizedId?: string) => {
    const byId = new Map(next.map((l) => [l.i, l]));
    const list = widgets.map((w) => {
      const l = byId.get(w.id);
      if (!l) return w;
      const before = places.get(w.id);
      const pulled = resizedId === w.id && before && before.h !== l.h;
      const height = pulled ? l.h * GRID.rowHeight - GRID.gap : w.layout?.height;
      return { ...w, layout: { x: l.x, y: l.y, w: l.w, ...(height ? { height } : {}) }, size: sizeForCols(w.kind, l.w) };
    });
    if (JSON.stringify(list.map((w) => w.layout)) === JSON.stringify(widgets.map((w) => w.layout))) return;
    setPending({ base: dash.widgets, list });
    onWidgets(list);
  };
  // Back to the starting layout: every card at its size's width and as tall as its content.
  const resetLayout = () => {
    const list = widgets.map(({ layout: _drop, ...w }) => w); // eslint-disable-line @typescript-eslint/no-unused-vars
    setPending({ base: dash.widgets, list });
    onWidgets(list);
  };
  const update = (id: string, next: DashboardWidget | null) =>
    onWidgets(next ? widgets.map((w) => (w.id === id ? next : w)) : widgets.filter((w) => w.id !== id));

  if (dash.widgets.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-14 text-center">
        <LayoutGrid className="size-6 text-muted-foreground" />
        <div>
          <p className="text-sm font-medium">{emptyText ?? "This dashboard is empty"}</p>
          <p className="text-sm text-muted-foreground">{canEdit ? "Choose Customise, then Add widget." : "Its owner hasn’t added any widgets yet."}</p>
        </div>
        {editing || !canEdit ? null : <Button size="sm" variant="outline" onClick={onEdit}><LayoutGrid /> Customise</Button>}
      </div>
    );
  }

  const phone = mounted && width < 768;
  const hasLayout = widgets.some((w) => w.layout);
  return (
    <div ref={containerRef} className={cn("wl-grid", editing && "wl-grid-editing")}>
      {editing ? (
        <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-(--brand)/25 bg-(--brand-soft) px-3.5 py-2.5 text-sm" role="status" data-testid="layout-editing">
          <LayoutGrid className="size-4 shrink-0 text-(--brand)" aria-hidden />
          <p className="min-w-0 flex-1"><span className="font-medium">Editing layout.</span> <span className="text-muted-foreground">Drag a card by its handle, pull its side to change the width or its bottom edge to fix the height, change its filter, or remove it. Press Done when you&apos;re finished.</span></p>
          {hasLayout ? (
            <Button size="sm" variant="ghost" className="shrink-0" onClick={resetLayout} data-testid="reset-layout">Reset layout</Button>
          ) : null}
        </div>
      ) : null}
      {!mounted ? null : phone ? (
        <div className="flex flex-col gap-4">
          {[...widgets].sort((a, b) => places.get(a.id)!.y - places.get(b.id)!.y || places.get(a.id)!.x - places.get(b.id)!.x).map((w) => (
            <div key={w.id} className="flex min-w-0 flex-col">
              <GridCard w={w} dash={dash} editing={editing} onChange={(n) => update(w.id, n)} />
            </div>
          ))}
        </div>
      ) : (
        <div style={{ marginRight: -GRID.gap }}>
          <ReactGridLayout
            width={width + GRID.gap}
            layout={layout}
            gridConfig={{ cols: GRID.cols, rowHeight: GRID.rowHeight, margin: [0, 0], containerPadding: [0, 0] }}
            dragConfig={{ enabled: editing, handle: ".wl-drag", threshold: 4 }}
            resizeConfig={{ enabled: editing, handles: ["se", "e", "s"] }}
            onDragStop={(next) => save(next)}
            onResizeStop={(next, _old, item) => save(next, item?.i)}
          >
            {widgets.map((w) => {
              const p = places.get(w.id)!;
              const fixed = w.layout?.height != null;
              return (
                <div key={w.id} className="wl-grid-item" style={{ paddingRight: GRID.gap, paddingBottom: GRID.gap }}>
                  {fixed ? (
                    <GridCard w={w} dash={dash} editing={editing} onChange={(n) => update(w.id, n)} fill />
                  ) : (
                    <FitCell id={w.id} height={p.h * GRID.rowHeight - GRID.gap} onMeasure={onMeasure}>
                      <GridCard w={w} dash={dash} editing={editing} onChange={(n) => update(w.id, n)} />
                    </FitCell>
                  )}
                </div>
              );
            })}
          </ReactGridLayout>
        </div>
      )}
    </div>
  );
}

/**
 * A card that is as tall as its content: it reports its natural height (measured with its
 * set height taken off for a moment, so a shrinking card is noticed too) and then takes the
 * height the grid gives it, so it lines up with a taller card beside it and charts can fill it.
 */
function FitCell({ id, height, onMeasure, children }: { id: string; height: number; onMeasure: (id: string, px: number) => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const keep = el.style.height;
        el.style.height = "auto";
        const px = Math.ceil(el.getBoundingClientRect().height);
        el.style.height = keep;
        if (px > 0) onMeasure(id, px);
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const mo = new MutationObserver(measure);
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    return () => { cancelAnimationFrame(frame); ro.disconnect(); mo.disconnect(); };
  }, [id, onMeasure]);
  return (
    <div ref={ref} className="flex min-w-0 flex-col *:flex-1" style={{ height }}>
      {children}
    </div>
  );
}

export function GridCard({ w, dash, editing, onChange, fill }: { w: DashboardWidget; dash: Board; editing: boolean; onChange: (w: DashboardWidget | null) => void; fill?: boolean }) {
  const def = widgetDef(w.kind);
  const label = w.title || def?.label || w.kind;
  return (
    // While editing, the card keeps its own size: the outline and the toolbar sit over its edge, so
    // the heights you see in Customise are the heights you get after Done.
    <div className={cn("relative flex min-w-0 flex-col", fill ? "h-full" : "flex-1", editing && "rounded-2xl outline-2 outline-offset-4 outline-dashed outline-(--brand)/45")} data-widget={w.kind}>
      {editing ? (
        <div className="absolute -top-4 left-3 z-10 flex max-w-[calc(100%-1.5rem)] items-center gap-1 rounded-lg border bg-background/95 px-1 py-0.5 shadow-sm backdrop-blur">
          <button
            type="button"
            className="wl-drag inline-flex size-7 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground active:cursor-grabbing"
            aria-label={`Move ${label}`}
          >
            <GripVertical className="size-4" />
          </button>
          <span className="min-w-0 max-w-40 truncate pr-1 text-xs font-medium text-muted-foreground">{label}</span>
          {w.kind === "breakdown" ? <GroupMenu w={w} onChange={onChange} /> : null}
          {w.kind === "wql" ? <WqlWidgetMenu w={w} onChange={onChange} /> : null}
          {w.kind === "wql_chart" ? <WqlChartMenu w={w} onChange={onChange} /> : null}
          {w.kind === "wql_compare" ? <WqlCompareMenu w={w} onChange={onChange} /> : null}
          {w.kind === "wql_table" ? <WqlTableMenu w={w} onChange={onChange} /> : null}
          {/* A WQL card's query is its whole filter, so the dashboard filter doesn't apply to it. */}
          {isPageCard(w.kind) || w.kind.startsWith("wql") ? null : <WidgetFilter w={w} dash={dash} onChange={onChange} />}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="size-7" aria-label={`Remove ${label}`} onClick={() => onChange(null)}><X /></Button>
            </TooltipTrigger>
            <TooltipContent>Remove</TooltipContent>
          </Tooltip>
        </div>
      ) : null}
      <div className={cn("flex min-h-0 flex-1 flex-col *:flex-1", fill && "wl-grid-body")}>
        <WidgetBody w={w} filter={mergeFilters(dash.filter, w.filter)} />
      </div>
    </div>
  );
}

export function SizeMenu({ w, def, onChange }: { w: DashboardWidget; def: WidgetDef | undefined; onChange: (w: DashboardWidget) => void }) {
  const sizes = WIDGET_SIZES.filter((s) => (def?.sizes ?? []).includes(s.value));
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="size-7" aria-label="Size"><Maximize2 /></Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>Size</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Size on wide screens</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={w.size} onValueChange={(v) => onChange({ ...w, size: v as WidgetSize })}>
          {sizes.map((s) => (
            <DropdownMenuRadioItem key={s.value} value={s.value}>{s.label} <span className="ml-auto pl-4 text-xs text-muted-foreground">{s.cols}/4</span></DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A widget's own filter: added to the dashboard's. Its dates replace the dashboard's when set. */
export function WidgetFilter({ w, dash, onChange }: { w: DashboardWidget; dash: Board; onChange: (w: DashboardWidget) => void }) {
  const own = !!(w.filter?.range || w.filter?.where?.length);
  const value: AnalyticsFilter = { range: w.filter?.range ?? dash.filter.range, where: w.filter?.where ?? [] };
  const set = (f: AnalyticsFilter) => {
    const sameRange = JSON.stringify(f.range) === JSON.stringify(dash.filter.range);
    const filter = { range: sameRange ? undefined : f.range, where: f.where.length ? f.where : undefined };
    onChange({ ...w, filter: filter.range || filter.where ? filter : undefined });
  };
  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button variant={own ? "secondary" : "ghost"} size="icon" className="size-7" aria-label={own ? "Widget filter (on)" : "Widget filter"}><Filter /></Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Filter for this widget</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" className="w-[min(36rem,calc(100vw-2rem))] space-y-3">
        <div>
          <p className="text-sm font-medium">Filter for this widget</p>
          <p className="text-xs text-muted-foreground">Added to the dashboard’s filter. Pick other dates to use them here instead.</p>
        </div>
        <FilterBar value={value} onChange={set} showSaved={false} />
        {own ? <Button variant="ghost" size="sm" onClick={() => onChange({ ...w, filter: undefined })}>Use only the dashboard’s filter</Button> : null}
      </PopoverContent>
    </Popover>
  );
}

/** What a widget's own filter adds, in words, for its description. */
export function useOwnFilterText(w: DashboardWidget): string | null {
  const { data: options } = useAnalyticsOptions(!!w.filter);
  if (!w.filter) return null;
  const parts = [
    ...(w.filter.where ?? []).map((c) => conditionText(c, options)),
    ...(w.filter.range ? [rangeLabel(w.filter.range, formatPlainDate)] : []),
  ];
  return parts.length ? parts.join(" · ") : null;
}

/* ------------------------------------------------------------------ widget bodies */

export function NoAccess({ label }: { label: string }) {
  return (
    <Widget title={label}>
      <div className="flex items-center gap-2 px-4 pb-5 text-sm text-muted-foreground md:px-5">
        <Lock className="size-4" /> You don’t have access to this widget.
      </div>
    </Widget>
  );
}


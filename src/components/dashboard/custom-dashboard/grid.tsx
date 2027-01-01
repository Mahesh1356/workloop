"use client";

import { createContext, useState, type ReactNode } from "react";
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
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
import { DASHBOARD_KINDS, MAX_WIDGETS, WIDGETS, WIDGET_SIZES, canUseWidget, isPageCard, newWidgetId, widgetDef, type DashboardWidget, type WidgetDef, type WidgetKind, type WidgetSize } from "@/lib/shared/dashboard-widgets";
import { WqlWidgetMenu } from "@/components/wql/wql-widget";
import { WqlChartMenu } from "@/components/wql/wql-chart";
import { WqlCompareMenu, WqlTableMenu } from "@/components/wql/wql-compare-table";
import { CHART_TEMPLATES } from "@/lib/shared/wql/group";
import { Widget } from "../widgets";
import { SPAN, useWidgetPerms } from "./main";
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

export function WidgetGrid({ dash, editing, onWidgets, onEdit, canEdit, emptyText }: {
  dash: Board; editing: boolean; onWidgets: (w: DashboardWidget[]) => void; onEdit: () => void; canEdit: boolean; emptyText?: string;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  // The new order shows at once on drop, before the save comes back, so the card
  // doesn't jump to its old place first. A fresh list from the server replaces it.
  const [pending, setPending] = useState<{ base: DashboardWidget[]; list: DashboardWidget[] } | null>(null);
  const widgets = pending && pending.base === dash.widgets ? pending.list : dash.widgets;
  const active = widgets.find((w) => w.id === activeId);
  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    if (!e.over || e.active.id === e.over.id) return;
    const from = widgets.findIndex((w) => w.id === e.active.id);
    const to = widgets.findIndex((w) => w.id === e.over!.id);
    if (from < 0 || to < 0) return;
    const next = arrayMove(widgets, from, to);
    setPending({ base: dash.widgets, list: next });
    onWidgets(next);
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

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={(e) => setActiveId(String(e.active.id))} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
      <SortableContext items={widgets.map((w) => w.id)} strategy={rectSortingStrategy} disabled={!editing}>
        {editing ? (
          <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-(--brand)/25 bg-(--brand-soft) px-3.5 py-2.5 text-sm" role="status" data-testid="layout-editing">
            <LayoutGrid className="size-4 shrink-0 text-(--brand)" aria-hidden />
            <p className="min-w-0"><span className="font-medium">Editing layout.</span> <span className="text-muted-foreground">Drag a card by its handle, change its size or filter, or remove it. Press Done when you&apos;re finished.</span></p>
          </div>
        ) : null}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {widgets.map((w) => (
            <SortableWidget key={w.id} w={w} dash={dash} editing={editing} onChange={(n) => update(w.id, n)} />
          ))}
        </div>
      </SortableContext>
      {/* What you're moving follows the pointer; its old spot shows where it will land. */}
      <DragOverlay dropAnimation={{ duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" }}>
        {active ? (
          <div className="pointer-events-none flex h-full flex-col overflow-hidden rounded-2xl border bg-card p-2 opacity-95 shadow-2xl ring-2 ring-(--brand)/40" style={{ transform: "rotate(1deg)" }}>
            <div className="mb-2 flex items-center gap-1.5 px-1 text-xs font-medium text-muted-foreground">
              <GripVertical className="size-4" aria-hidden />
              <span className="truncate">{active.title || widgetDef(active.kind)?.label || active.kind}</span>
            </div>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden *:flex-1">
              <WidgetBody w={active} filter={mergeFilters(dash.filter, active.filter)} />
            </div>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

export function SortableWidget({ w, dash, editing, onChange }: { w: DashboardWidget; dash: Board; editing: boolean; onChange: (w: DashboardWidget | null) => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: w.id, disabled: !editing });
  const def = widgetDef(w.kind);
  const label = w.title || def?.label || w.kind;
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("flex min-w-0 flex-col", SPAN[w.size], editing && "rounded-2xl border border-dashed border-(--brand)/40 bg-(--brand-soft)/50 p-2", isDragging && "border-2 border-(--brand)/70 bg-(--brand-soft) [&>*]:invisible")}
      data-widget={w.kind}
      data-drop-target={isDragging ? "" : undefined}
    >
      {editing ? (
        <div className="mb-2 flex items-center gap-1 rounded-lg bg-background/80 px-1 py-0.5">
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            className="inline-flex size-7 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground active:cursor-grabbing"
            aria-label={`Move ${label}`}
          >
            <GripVertical className="size-4" />
          </button>
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground">{label}</span>
          {w.kind === "breakdown" ? <GroupMenu w={w} onChange={onChange} /> : null}
          {w.kind === "wql" ? <WqlWidgetMenu w={w} onChange={onChange} /> : null}
          {w.kind === "wql_chart" ? <WqlChartMenu w={w} onChange={onChange} /> : null}
          {w.kind === "wql_compare" ? <WqlCompareMenu w={w} onChange={onChange} /> : null}
          {w.kind === "wql_table" ? <WqlTableMenu w={w} onChange={onChange} /> : null}
          {/* A WQL card's query is its whole filter, so the dashboard filter doesn't apply to it. */}
          {isPageCard(w.kind) || w.kind.startsWith("wql") ? null : <WidgetFilter w={w} dash={dash} onChange={onChange} />}
          <SizeMenu w={w} def={def} onChange={onChange} />
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="size-7" aria-label={`Remove ${label}`} onClick={() => onChange(null)}><X /></Button>
            </TooltipTrigger>
            <TooltipContent>Remove</TooltipContent>
          </Tooltip>
        </div>
      ) : null}
      <div className="flex min-h-0 flex-1 flex-col *:flex-1">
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


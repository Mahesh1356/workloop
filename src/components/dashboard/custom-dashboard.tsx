"use client";

/**
 * WL-19: a dashboard each person arranges for themselves. Several dashboards per person,
 * each with its own filter. In Customise mode widgets can be added, removed, dragged into
 * a new order, resized and given a filter of their own. Changes save as you go.
 */

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Check, ChevronDown, Copy, Eye, Filter, Globe, Share2, Users, Gauge, GripVertical, HeartHandshake, LayoutGrid, Lock, Maximize2, Pencil, Plus, Rows3, Trash2, X,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import Link from "@/components/app/link";
import { PageHeader, PageIcon } from "@/components/common/page";
import { pendingClass, pendingProps } from "@/components/common/pending";
import { StorageMeter } from "@/components/media/storage-meter";
import { FilterBar, conditionText } from "@/components/analytics/filter-bar";
import { useAnalytics, useAnalyticsOptions } from "@/components/analytics/hooks";
import { ExportMenu } from "./export-menu";
import { isAdmin, useMe, usePeople } from "@/lib/client/hooks";
import { useTeams } from "@/components/settings/hooks";
import { UserAvatar } from "@/components/common/user-avatar";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { can } from "@/components/settings/roles-hooks";
import { cn } from "@/lib/utils";
import { formatPlainDate, todayUtc } from "@/lib/shared/dates";
import { mergeFilters, rangeLabel, resolveRange, type AnalyticsFilter } from "@/lib/shared/analytics-filter";
import {
  BREAKDOWN_GROUPS, DASHBOARD_KINDS, MAX_DASHBOARDS, MAX_WIDGETS, WIDGETS, WIDGET_SIZES, canUseWidget, isPageCard, newWidgetId, widgetDef,
  type DashboardWidget, type WidgetDef, type WidgetKind, type WidgetSize,
} from "@/lib/shared/dashboard-widgets";
import {
  useCreateDashboard, useDashPeople, useDashboardEdits, useDashboards, useDeleteDashboard, useSetDefaultDashboard, useShareDashboard,
  useSwitchDashboard, type Dashboard,
} from "./hooks";
import type { Overdue, ProjectHealth, Throughput, WorkloadRow } from "./types";
import { AgeingWidget, BreakdownWidget, CfdWidget, CycleTimeWidget, SprintsWidget, groupLabel } from "./flow-widgets";
import { WqlWidget, WqlWidgetMenu } from "@/components/wql/wql-widget";
import { HEALTH_RULE, HealthGrid, KpiRow, OverdueList, ThroughputChart, Widget, WidgetError, WorkloadTable } from "./widgets";

/** Tailwind needs whole class names, so each size spells out its columns. */
const SPAN: Record<WidgetSize, string> = {
  s: "md:col-span-1 xl:col-span-1",
  m: "md:col-span-2 xl:col-span-2",
  l: "md:col-span-2 xl:col-span-3",
  xl: "md:col-span-2 xl:col-span-4",
};

/** The permissions any widget asks for, that this person holds. */
function useWidgetPerms() {
  const { data: me } = useMe();
  return useMemo(() => {
    const all = new Set((WIDGETS as readonly WidgetDef[]).flatMap((w) => w.anyOf ?? []));
    return [...all].filter((p) => can(me, p));
  }, [me]);
}

export function CustomDashboard() {
  const list = useDashboards();
  const { data: me } = useMe();
  const widgetPerms = useWidgetPerms();
  const { change, saving } = useDashboardEdits();
  const [editing, setEditing] = useState(false);
  // A dashboard shared with me: I can change its filter for myself, without saving it (WL-20).
  const [viewFilter, setViewFilter] = useState<{ id: string; filter: AnalyticsFilter } | null>(null);
  const create = useCreateDashboard();
  const all = list.data ? [...list.data.dashboards, ...list.data.shared] : [];
  const base = all.find((d) => d.id === list.data?.current_id) ?? list.data?.dashboards[0];

  if (list.error) {
    return (
      <>
        <Header />
        <div className="page-width px-4 py-4 md:px-6 md:py-6"><WidgetError error={list.error} /></div>
      </>
    );
  }
  if (!base) return <DashboardSkeleton />;

  const dash = !base.mine && viewFilter?.id === base.id ? { ...base, filter: viewFilter.filter } : base;
  const { from, to } = resolveRange(dash.filter.range, todayUtc());
  const shareNote = base.mine
    ? base.shares && (base.shares.everyone || base.shares.teams.length || base.shares.people.length) ? " · Shared" : ""
    : ` · Shared by ${base.owner?.display_name ?? "someone"}`;
  const copy = () => create.mutate({ name: base.name.slice(0, 80), copy_from: base.id });

  return (
    <>
      <Header
        title={
          <DashboardSwitcher
            current={base}
            mine={list.data!.dashboards}
            shared={list.data!.shared}
            onRename={(name) => change(base.id, { name })}
            onSwitch={() => { setEditing(false); setViewFilter(null); }}
          />
        }
        description={`${formatPlainDate(from)} – ${formatPlainDate(to)}${shareNote}${saving ? " · Saving…" : ""}`}
      >
        <Button variant="ghost" size="sm" asChild><Link href="/dashboard/people/me"><UserRound /> 1:1 view</Link></Button>
        {!editing && can(me, "analytics.export") ? <ExportMenu widgets={dash.widgets} filter={dash.filter} perms={widgetPerms} /> : null}
        {base.mine ? (
          <>
            {editing ? <AddWidget dash={dash} onAdd={(w) => change(dash.id, { widgets: [...dash.widgets, w] })} /> : <ShareDashboard dash={base} />}
            <Button variant={editing ? "default" : "outline"} size="sm" onClick={() => setEditing((v) => !v)} aria-pressed={editing}>
              {editing ? <><Check /> Done</> : <><LayoutGrid /> Customise</>}
            </Button>
          </>
        ) : (
          <Button variant="outline" size="sm" onClick={copy} disabled={create.isPending}><Copy /> Make a copy</Button>
        )}
      </Header>
      <div className="page-width space-y-4 px-4 py-4 md:px-6 md:py-6">
        {base.mine ? null : (
          <p className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            <Eye className="size-3.5 shrink-0" />
            Only {base.owner?.display_name ?? "the owner"} can change this dashboard. Filters you pick here aren’t saved; make a copy to keep your own version. Numbers follow your own permissions.
          </p>
        )}
        <FilterBar
          value={dash.filter}
          onChange={(filter) => (base.mine ? change(base.id, { filter }) : setViewFilter({ id: base.id, filter }))}
          showSaved
        />
        <WidgetGrid dash={dash} editing={editing && base.mine} onWidgets={(widgets) => change(dash.id, { widgets })} onEdit={() => setEditing(true)} canEdit={base.mine} />
        {/* Only for people the storage API allows (WL-49: members got a 403 on every visit). */}
        {isAdmin(me) && can(me, "media.manage") ? <StorageMeter compact /> : null}
      </div>
    </>
  );
}

function Header({ title, description, children }: { title?: ReactNode; description?: string; children?: ReactNode }) {
  return (
    <PageHeader
      contained
      stackUntil="lg"
      icon={<PageIcon icon={Gauge} />}
      title={title ?? "Dashboard"}
      description={description ?? "How projects are moving and where work is piling up"}
      actions={children}
    />
  );
}

function DashboardSkeleton() {
  return (
    <>
      <Header />
      <div className="page-width space-y-4 px-4 py-4 md:px-6 md:py-6" role="status" aria-label="Loading dashboard" aria-busy="true">
        <Skeleton className="h-8 w-80" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>
        <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-72" /><Skeleton className="h-72" /></div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ switch, new, rename, delete */

function DashboardSwitcher({ current, mine, shared, onRename, onSwitch }: {
  current: Dashboard; mine: Dashboard[]; shared: Dashboard[]; onRename: (name: string) => void; onSwitch: () => void;
}) {
  const switchTo = useSwitchDashboard();
  const create = useCreateDashboard();
  const remove = useDeleteDashboard();
  const [renaming, setRenaming] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const full = mine.length >= MAX_DASHBOARDS;

  if (renaming) {
    return (
      <RenameInput
        initial={current.name}
        onDone={(name) => {
          setRenaming(false);
          if (name && name !== current.name) onRename(name);
        }}
      />
    );
  }
  const go = (id: string) => { onSwitch(); switchTo(id); };
  const make = (copy_from?: string) =>
    create.mutate(
      { name: copy_from ? (current.mine ? `${current.name} (copy)` : current.name).slice(0, 80) : "New dashboard", copy_from },
      { onSuccess: () => { onSwitch(); setRenaming(true); } },
    );

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className="-mx-1 inline-flex max-w-full items-center gap-1 rounded-md px-1 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none" aria-label={`Dashboard: ${current.name}. Switch, rename or add a dashboard`}>
            <span className="whitespace-nowrap">{current.name}</span>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72">
          <DropdownMenuRadioGroup value={current.id} onValueChange={go}>
            <DropdownMenuLabel className="text-xs text-muted-foreground">Your dashboards</DropdownMenuLabel>
            {mine.map((d) => (
              <DropdownMenuRadioItem key={d.id} value={d.id}>
                <span className="truncate">{d.name}</span>
                {d.is_default ? <Badge variant="secondary" className="ml-auto text-3xs">Default</Badge> : null}
              </DropdownMenuRadioItem>
            ))}
            {shared.length ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs text-muted-foreground">Shared with you</DropdownMenuLabel>
                {shared.map((d) => (
                  <DropdownMenuRadioItem key={d.id} value={d.id}>
                    <span className="min-w-0 flex-1 truncate">{d.name}</span>
                    <span className="ml-2 max-w-24 shrink-0 truncate text-xs text-muted-foreground">{d.owner?.display_name}</span>
                  </DropdownMenuRadioItem>
                ))}
              </>
            ) : null}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={full || create.isPending} onSelect={() => make()}><Plus /> New dashboard</DropdownMenuItem>
          <DropdownMenuItem disabled={full || create.isPending} onSelect={() => make(current.id)}><Copy /> {current.mine ? "Duplicate this one" : "Make a copy"}</DropdownMenuItem>
          {current.mine ? (
            <>
              <DropdownMenuItem onSelect={() => setRenaming(true)}><Pencil /> Rename</DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onSelect={() => setConfirm(true)}><Trash2 /> Delete</DropdownMenuItem>
            </>
          ) : null}
          {full ? <p className="px-2 py-1.5 text-xs text-muted-foreground">You can have up to {MAX_DASHBOARDS} dashboards.</p> : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{current.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Its layout and filters are deleted, and people it’s shared with lose it. Tickets and numbers aren’t affected.
              {mine.length === 1 ? " You’ll get a fresh dashboard next time you open this page." : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => {
                const next = mine.find((d) => d.id !== current.id);
                if (next) go(next.id);
                remove.mutate(current.id);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function RenameInput({ initial, onDone }: { initial: string; onDone: (name: string | null) => void }) {
  const [v, setV] = useState(initial);
  return (
    <form
      className="flex items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        onDone(v.trim() || null);
      }}
    >
      <Input
        autoFocus
        value={v}
        maxLength={80}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => onDone(v.trim() || null)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onDone(null);
        }}
        onFocus={(e) => e.currentTarget.select()}
        aria-label="Dashboard name"
        className="h-8 w-64 text-base font-semibold"
      />
    </form>
  );
}

/* ------------------------------------------------------------------ add a widget */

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

function SortableWidget({ w, dash, editing, onChange }: { w: DashboardWidget; dash: Board; editing: boolean; onChange: (w: DashboardWidget | null) => void }) {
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
          {/* A WQL card's query is its whole filter, so the dashboard filter doesn't apply to it. */}
          {isPageCard(w.kind) || w.kind === "wql" ? null : <WidgetFilter w={w} dash={dash} onChange={onChange} />}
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

function SizeMenu({ w, def, onChange }: { w: DashboardWidget; def: WidgetDef | undefined; onChange: (w: DashboardWidget) => void }) {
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
function WidgetFilter({ w, dash, onChange }: { w: DashboardWidget; dash: Board; onChange: (w: DashboardWidget) => void }) {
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
function useOwnFilterText(w: DashboardWidget): string | null {
  const { data: options } = useAnalyticsOptions(!!w.filter);
  if (!w.filter) return null;
  const parts = [
    ...(w.filter.where ?? []).map((c) => conditionText(c, options)),
    ...(w.filter.range ? [rangeLabel(w.filter.range, formatPlainDate)] : []),
  ];
  return parts.length ? parts.join(" · ") : null;
}

/* ------------------------------------------------------------------ widget bodies */

function NoAccess({ label }: { label: string }) {
  return (
    <Widget title={label}>
      <div className="flex items-center gap-2 px-4 pb-5 text-sm text-muted-foreground md:px-5">
        <Lock className="size-4" /> You don’t have access to this widget.
      </div>
    </Widget>
  );
}

function WidgetBody({ w, filter }: { w: DashboardWidget; filter: AnalyticsFilter }) {
  const perms = useWidgetPerms();
  const extra = useContext(ExtraWidgets);
  if (isPageCard(w.kind)) return extra?.(w) ?? null;
  const def = widgetDef(w.kind);
  const label = w.title || def?.label || w.kind;
  if (!def || !canUseWidget(w.kind, perms)) return <NoAccess label={label} />;
  switch (w.kind) {
    case "kpis": return <KpisWidget filter={filter} />;
    case "health": return <HealthWidget w={w} filter={filter} label={label} />;
    case "throughput": return <ThroughputWidget w={w} filter={filter} label={label} />;
    case "overdue": return <OverdueWidget w={w} filter={filter} label={label} />;
    case "workload": return <WorkloadWidget w={w} filter={filter} label={label} />;
    case "wql": return <WqlWidget w={w} label={label} />;
    default: return <FlowBody w={w} filter={filter} label={label} />;
  }
}

function withOwn(base: ReactNode, own: string | null): ReactNode {
  if (!own) return base;
  return (
    <span className="flex flex-col gap-0.5">
      <span>{base}</span>
      <span className="inline-flex items-center gap-1 text-xs"><Filter className="size-3" /> {own}</span>
    </span>
  );
}

function KpisWidget({ filter }: { filter: AnalyticsFilter }) {
  // Same numbers as Throughput, so the two share one request.
  const q = useAnalytics<Throughput>("throughput", filter);
  if (q.error) return <WidgetError error={q.error} />;
  return (
    <div {...pendingProps(q.isPlaceholderData)} className={pendingClass(q.isPlaceholderData)}>
      <KpiRow t={q.data} loading={q.isPending || q.isPlaceholderData} />
    </div>
  );
}

function HealthWidget({ w, filter, label }: { w: DashboardWidget; filter: AnalyticsFilter; label: string }) {
  const q = useAnalytics<ProjectHealth[]>("health", filter);
  const own = useOwnFilterText(w);
  const personFiltered = filter.where.some((c) => c.field === "assignee" || c.field === "reporter" || c.field === "team");
  return (
    <Widget
      title={label}
      description={withOwn(personFiltered ? "Health covers whole projects, not the people filtered." : "Milestone projections, or overdue share where there's no target date.", own)}
      info={HEALTH_RULE}
      refreshing={q.isPlaceholderData}
    >
      {q.error ? <WidgetError error={q.error} /> : <HealthGrid rows={q.data} loading={q.isPending || q.isPlaceholderData} />}
    </Widget>
  );
}

function ThroughputWidget({ w, filter, label }: { w: DashboardWidget; filter: AnalyticsFilter; label: string }) {
  const q = useAnalytics<Throughput>("throughput", filter);
  const own = useOwnFilterText(w);
  return (
    <Widget title={label} description={withOwn("Tickets finished and created per week", own)} refreshing={q.isPlaceholderData} fill>
      {q.error ? <WidgetError error={q.error} /> : <ThroughputChart t={q.data} loading={q.isPending || q.isPlaceholderData} />}
    </Widget>
  );
}

/** Widgets with lists show this many rows; the rest open in a side panel. */
const SHOWN = 10;
/** Rows added each time Show more is pressed in the side panel. */
const PAGE = 25;
/** The most the side panel asks for at once (the API's own limit). */
const ALL_LIMIT = 200;

function ShowAllButton({ count, noun, onClick }: { count: number; noun: string; onClick: () => void }) {
  return (
    <div className="mt-2 flex justify-center border-t pt-2">
      <Button variant="ghost" size="sm" onClick={onClick}>Show all {count} {noun}</Button>
    </div>
  );
}

/** A side panel with everything a widget lists, a page at a time. */
function ShowAllSheet({ open, onOpenChange, title, description, total, shown, onMore, children }: {
  open: boolean; onOpenChange: (v: boolean) => void; title: string; description: ReactNode;
  total: number; shown: number; onMore: () => void; children: ReactNode;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-3xl">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <div className="px-5 py-4">
          {children}
          <div className="mt-3 flex flex-col items-center gap-2 text-xs text-muted-foreground">
            <span>Showing {Math.min(shown, total)} of {total}</span>
            {shown < total ? <Button variant="outline" size="sm" onClick={onMore}>Show more</Button> : null}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function OverdueWidget({ w, filter, label }: { w: DashboardWidget; filter: AnalyticsFilter; label: string }) {
  const q = useAnalytics<Overdue>("overdue", filter, { limit: SHOWN });
  const own = useOwnFilterText(w);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const all = useAnalytics<Overdue>("overdue", filter, { limit: ALL_LIMIT, enabled: open });
  const total = q.data?.total ?? 0;
  return (
    <Widget title={label} description={withOwn(q.data ? `${total} open past their due date` : "Open past their due date", own)} refreshing={q.isPlaceholderData}>
      {q.error ? <WidgetError error={q.error} /> : (
        <OverdueList
          data={q.data}
          loading={q.isPending || q.isPlaceholderData}
          footer={total > SHOWN ? <ShowAllButton count={total} noun="overdue" onClick={() => { setShown(PAGE); setOpen(true); }} /> : null}
        />
      )}
      <ShowAllSheet
        open={open}
        onOpenChange={setOpen}
        title={label}
        description={withOwn(
          total > ALL_LIMIT ? `${total} open past their due date. The oldest ${ALL_LIMIT} are listed; add a filter to narrow it down.` : `${total} open past their due date, oldest first.`,
          own,
        )}
        total={Math.min(total, ALL_LIMIT)}
        shown={shown}
        onMore={() => setShown((n) => n + PAGE)}
      >
        {all.error ? <WidgetError error={all.error} /> : (
          <OverdueList
            data={all.data ? { total: all.data.total, items: all.data.items.slice(0, shown) } : undefined}
            loading={all.isPending}
            footer={null}
          />
        )}
      </ShowAllSheet>
    </Widget>
  );
}

function WorkloadWidget({ w, filter, label }: { w: DashboardWidget; filter: AnalyticsFilter; label: string }) {
  const q = useAnalytics<{ from: string; to: string; people: WorkloadRow[] }>("workload", filter);
  const { data: visible } = useDashPeople();
  const own = useOwnFilterText(w);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const people = q.data?.people;
  const note = (
    <span className="inline-flex items-center gap-1.5">
      <HeartHandshake className="size-3.5" /> Use this to balance work, not to score people. Sorted by name.
      {visible?.scope === "some" ? " Shows you and the people in teams and projects you lead." : null}
    </span>
  );
  return (
    <Widget title={label} description={withOwn(note, own)} refreshing={q.isPlaceholderData}>
      {q.error ? <WidgetError error={q.error} /> : (
        <>
          <WorkloadTable rows={people?.slice(0, SHOWN)} loading={q.isPending || q.isPlaceholderData} />
          {people && people.length > SHOWN ? (
            <ShowAllButton count={people.length} noun="people" onClick={() => { setShown(PAGE); setOpen(true); }} />
          ) : null}
        </>
      )}
      <ShowAllSheet
        open={open}
        onOpenChange={setOpen}
        title={label}
        description={withOwn(note, own)}
        total={people?.length ?? 0}
        shown={shown}
        onMore={() => setShown((n) => n + PAGE)}
      >
        <WorkloadTable rows={people?.slice(0, shown)} loading={false} />
      </ShowAllSheet>
    </Widget>
  );
}

/* ------------------------------------------------------------------ WL-20: share */

function ShareDashboard({ dash }: { dash: Dashboard }) {
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  const shared = !!dash.shares && (dash.shares.everyone || dash.shares.teams.length > 0 || dash.shares.people.length > 0);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Share2 /> {shared ? "Shared" : "Share"}
      </Button>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle>Share “{dash.name}”</SheetTitle>
          <SheetDescription>
            People you share with can open it and make their own copy. Only you can change it. Each person sees only the
            numbers their role allows.
          </SheetDescription>
        </SheetHeader>
        {open ? <ShareForm key={dash.id} dash={dash} canShareWide={can(me, "dashboards.share")} admin={isAdmin(me)} myId={me?.user.user_id} onDone={() => setOpen(false)} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function ShareForm({ dash, canShareWide, admin, myId, onDone }: { dash: Dashboard; canShareWide: boolean; admin: boolean; myId?: string; onDone: () => void }) {
  const share = useShareDashboard();
  const setDefault = useSetDefaultDashboard();
  const { data: teams } = useTeams();
  const { data: people } = usePeople();
  const [everyone, setEveryone] = useState(dash.shares?.everyone ?? false);
  const [teamIds, setTeamIds] = useState<string[]>(dash.shares?.teams ?? []);
  const [peopleIds, setPeopleIds] = useState<string[]>(dash.shares?.people ?? []);
  const [q, setQ] = useState("");
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const others = (people ?? []).filter((p) => p.user_id !== myId && p.workspace_role !== "guest");
  const matches = others.filter((p) => `${p.display_name} ${p.email}`.toLowerCase().includes(q.trim().toLowerCase()));
  const changed =
    everyone !== (dash.shares?.everyone ?? false) ||
    JSON.stringify([...teamIds].sort()) !== JSON.stringify([...(dash.shares?.teams ?? [])].sort()) ||
    JSON.stringify([...peopleIds].sort()) !== JSON.stringify([...(dash.shares?.people ?? [])].sort());

  return (
    <div className="flex flex-col">
      <section className="space-y-2 border-b px-5 py-4">
        <div className="flex items-start gap-3">
          <Globe className="mt-0.5 size-4 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <Label htmlFor="share-everyone" className="text-sm font-medium">Everyone in the workspace</Label>
            <p className="text-xs text-muted-foreground">Everyone whose role can see the dashboard.</p>
          </div>
          <Switch id="share-everyone" checked={everyone} onCheckedChange={setEveryone} disabled={!canShareWide && !everyone} />
        </div>
        {!canShareWide ? (
          <p className="flex items-center gap-1 text-xs text-muted-foreground"><Lock className="size-3" /> Sharing with teams or everyone needs the Share dashboards permission.</p>
        ) : null}
        {admin ? (
          <div className="flex items-start gap-3 pt-2">
            <LayoutGrid className="mt-0.5 size-4 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <Label htmlFor="share-default" className="text-sm font-medium">Default for new people</Label>
              <p className="text-xs text-muted-foreground">People opening the dashboard for the first time get a copy of this one. Needs Everyone.</p>
            </div>
            <Switch
              id="share-default"
              checked={dash.is_default}
              disabled={!dash.shares?.everyone || setDefault.isPending}
              onCheckedChange={(v) => setDefault.mutate(v ? dash.id : null)}
            />
          </div>
        ) : null}
      </section>

      <section className="space-y-2 border-b px-5 py-4">
        <p className="flex items-center gap-2 text-sm font-medium"><Users className="size-4 text-muted-foreground" /> Teams</p>
        {!teams ? <Skeleton className="h-16 w-full" /> : !teams.length ? <p className="text-xs text-muted-foreground">No teams yet.</p> : (
          <ul className="space-y-1">
            {teams.map((t) => (
              <li key={t.id}>
                <label className={cn("flex items-center gap-2 rounded-md px-1 py-1 text-sm", canShareWide ? "hover:bg-muted/60" : "opacity-60")}>
                  <Checkbox checked={teamIds.includes(t.id)} disabled={!canShareWide && !teamIds.includes(t.id)} onCheckedChange={() => setTeamIds((l) => toggle(l, t.id))} />
                  <span className="min-w-0 flex-1 truncate">{t.name}</span>
                  <span className="text-xs text-muted-foreground">{t.members.length} {t.members.length === 1 ? "person" : "people"}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2 px-5 py-4">
        <p className="text-sm font-medium">People</p>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people…" aria-label="Search people" className="h-8" />
        <ul className="max-h-72 space-y-1 overflow-y-auto">
          {matches.map((p) => (
            <li key={p.user_id}>
              <label className="flex items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-muted/60">
                <Checkbox checked={peopleIds.includes(p.user_id)} onCheckedChange={() => setPeopleIds((l) => toggle(l, p.user_id))} />
                <UserAvatar user={p} size="xs" />
                <span className="min-w-0 flex-1 truncate">{p.display_name}</span>
              </label>
            </li>
          ))}
          {!people ? <li><Skeleton className="h-24 w-full" /></li> : matches.length === 0 ? <li className="px-1 py-2 text-xs text-muted-foreground">No one found.</li> : null}
        </ul>
      </section>

      <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-background px-5 py-3">
        <Button variant="ghost" size="sm" onClick={onDone}>Cancel</Button>
        <Button
          size="sm"
          disabled={!changed || share.isPending}
          onClick={() => share.mutate({ id: dash.id, everyone, teams: teamIds, people: peopleIds }, { onSuccess: onDone })}
        >
          Save
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ WL-21: flow widgets */

function FlowBody({ w, filter, label }: { w: DashboardWidget; filter: AnalyticsFilter; label: string }) {
  const own = useOwnFilterText(w);
  const { data: options } = useAnalyticsOptions(w.kind === "breakdown" && !!w.group?.startsWith("field:"));
  const description = (base: ReactNode) => withOwn(base, own);
  switch (w.kind) {
    case "cycle_time": return <CycleTimeWidget filter={filter} label={label} description={description} />;
    case "ageing": return <AgeingWidget filter={filter} label={label} description={description} />;
    case "cfd": return <CfdWidget filter={filter} label={label} description={description} />;
    case "sprints": return <SprintsWidget filter={filter} label={label} description={description} />;
    case "breakdown": {
      const group = w.group ?? "status";
      return <BreakdownWidget filter={filter} label={label} group={group} groupName={groupLabel(group, options?.fields)} description={description} />;
    }
    default: return <NoAccess label={label} />;
  }
}

/** Breakdown: what to group by, including custom fields. */
function GroupMenu({ w, onChange }: { w: DashboardWidget; onChange: (w: DashboardWidget) => void }) {
  const { data: options } = useAnalyticsOptions();
  const fields = [...new Map((options?.fields ?? []).map((f) => [f.id, f])).values()];
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="size-7" aria-label="Group by"><Rows3 /></Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>Group by</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Group by</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={w.group ?? "status"} onValueChange={(group) => onChange({ ...w, group })}>
          {BREAKDOWN_GROUPS.map((g) => <DropdownMenuRadioItem key={g.value} value={g.value}>{g.label}</DropdownMenuRadioItem>)}
          {fields.length ? <DropdownMenuSeparator /> : null}
          {fields.map((f) => (
            <DropdownMenuRadioItem key={f.id} value={`field:${f.id}`}>
              <span className="truncate">{f.name}</span>
              <span className="ml-auto pl-3 text-xs text-muted-foreground">{f.project_key}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

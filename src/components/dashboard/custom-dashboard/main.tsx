"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Check, ChevronDown, Copy, Eye, Gauge, LayoutGrid, Pencil, Plus, Trash2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import Link from "@/components/app/link";
import { PageHeader, PageIcon } from "@/components/common/page";
import { StorageMeter } from "@/components/media/storage-meter";
import { FilterBar } from "@/components/analytics/filter-bar";
import { ExportMenu } from "../export-menu";
import { isAdmin, useMe } from "@/lib/client/hooks";
import { can } from "@/components/settings/roles-hooks";
import { formatPlainDate, todayUtc } from "@/lib/shared/dates";
import { resolveRange, type AnalyticsFilter } from "@/lib/shared/analytics-filter";
import { MAX_DASHBOARDS, WIDGETS, type WidgetDef, type WidgetSize } from "@/lib/shared/dashboard-widgets";
import { useCreateDashboard, useDashboardEdits, useDashboards, useDeleteDashboard, useSwitchDashboard, type Dashboard } from "../hooks";
import { WidgetError } from "../widgets";
import { AddWidget, WidgetGrid } from "./grid";
import { ShareDashboard } from "./share";

/** Tailwind needs whole class names, so each size spells out its columns. */
export const SPAN: Record<WidgetSize, string> = {
  s: "md:col-span-1 xl:col-span-1",
  m: "md:col-span-2 xl:col-span-2",
  l: "md:col-span-2 xl:col-span-3",
  xl: "md:col-span-2 xl:col-span-4",
};

/** The permissions any widget asks for, that this person holds. */
export function useWidgetPerms() {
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
          <p className="flex items-center gap-2 rounded-xl border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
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

export function Header({ title, description, children }: { title?: ReactNode; description?: string; children?: ReactNode }) {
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

export function DashboardSkeleton() {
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

export function DashboardSwitcher({ current, mine, shared, onRename, onSwitch }: {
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

export function RenameInput({ initial, onDone }: { initial: string; onDone: (name: string | null) => void }) {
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


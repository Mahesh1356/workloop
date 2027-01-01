"use client";

import { useContext, useState, type ReactNode } from "react";
import { Filter, HeartHandshake, Rows3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { pendingClass, pendingProps } from "@/components/common/pending";
import { useAnalytics, useAnalyticsOptions } from "@/components/analytics/hooks";
import { type AnalyticsFilter } from "@/lib/shared/analytics-filter";
import { BREAKDOWN_GROUPS, canUseWidget, isPageCard, widgetDef, type DashboardWidget } from "@/lib/shared/dashboard-widgets";
import { useDashPeople } from "../hooks";
import type { Overdue, ProjectHealth, Throughput, WorkloadRow } from "../types";
import { AgeingWidget, BreakdownWidget, CfdWidget, CycleTimeWidget, SprintsWidget, groupLabel } from "../flow-widgets";
import { WqlWidget } from "@/components/wql/wql-widget";
import { WqlChartWidget } from "@/components/wql/wql-chart";
import { WqlCompareWidget, WqlTableWidget } from "@/components/wql/wql-compare-table";
import { HEALTH_RULE, HealthGrid, KpiRow, OverdueList, ThroughputChart, Widget, WidgetError, WorkloadTable } from "../widgets";
import { useWidgetPerms } from "./main";
import { FIT_FETCH, FitRows } from "../fit-rows";
import { ExtraWidgets, NoAccess, useOwnFilterText } from "./grid";

export function WidgetBody({ w, filter }: { w: DashboardWidget; filter: AnalyticsFilter }) {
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
    case "wql_chart": return <WqlChartWidget w={w} label={label} />;
    case "wql_compare": return <WqlCompareWidget w={w} label={label} />;
    case "wql_table": return <WqlTableWidget w={w} label={label} />;
    default: return <FlowBody w={w} filter={filter} label={label} />;
  }
}

export function withOwn(base: ReactNode, own: string | null): ReactNode {
  if (!own) return base;
  return (
    <span className="flex flex-col gap-0.5">
      <span>{base}</span>
      <span className="inline-flex items-center gap-1 text-xs"><Filter className="size-3" /> {own}</span>
    </span>
  );
}

export function KpisWidget({ filter }: { filter: AnalyticsFilter }) {
  // Same numbers as Throughput, so the two share one request.
  const q = useAnalytics<Throughput>("throughput", filter);
  if (q.error) return <WidgetError error={q.error} />;
  return (
    <div {...pendingProps(q.isPlaceholderData)} className={pendingClass(q.isPlaceholderData)}>
      <KpiRow t={q.data} loading={q.isPending || q.isPlaceholderData} />
    </div>
  );
}

export function HealthWidget({ w, filter, label }: { w: DashboardWidget; filter: AnalyticsFilter; label: string }) {
  const q = useAnalytics<ProjectHealth[]>("health", filter);
  const own = useOwnFilterText(w);
  const personFiltered = filter.where.some((c) => c.field === "assignee" || c.field === "reporter" || c.field === "team");
  return (
    <Widget
      title={label}
      description={withOwn(personFiltered ? "Health covers whole projects, not the people filtered." : "Milestone projections, or overdue share where there's no target date.", own)}
      info={HEALTH_RULE}
      refreshing={q.isPlaceholderData}
      fill
    >
      {q.error ? <WidgetError error={q.error} /> : <HealthGrid rows={q.data} loading={q.isPending || q.isPlaceholderData} />}
    </Widget>
  );
}

export function ThroughputWidget({ w, filter, label }: { w: DashboardWidget; filter: AnalyticsFilter; label: string }) {
  const q = useAnalytics<Throughput>("throughput", filter);
  const own = useOwnFilterText(w);
  return (
    <Widget title={label} description={withOwn("Tickets finished and created per week", own)} refreshing={q.isPlaceholderData} fill>
      {q.error ? <WidgetError error={q.error} /> : <ThroughputChart t={q.data} loading={q.isPending || q.isPlaceholderData} />}
    </Widget>
  );
}

/** Widgets with lists show this many rows; the rest open in a side panel. */
export const SHOWN = 10;
/** Rows added each time Show more is pressed in the side panel. */
export const PAGE = 25;
/** The most the side panel asks for at once (the API's own limit). */
export const ALL_LIMIT = 200;

export function ShowAllButton({ count, noun, onClick }: { count: number; noun: string; onClick: () => void }) {
  return (
    <div className="mt-2 flex justify-center border-t pt-2">
      <Button variant="ghost" size="sm" onClick={onClick}>Show all {count} {noun}</Button>
    </div>
  );
}

/** A side panel with everything a widget lists, a page at a time. */
export function ShowAllSheet({ open, onOpenChange, title, description, total, shown, onMore, children }: {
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

export function OverdueWidget({ w, filter, label }: { w: DashboardWidget; filter: AnalyticsFilter; label: string }) {
  const q = useAnalytics<Overdue>("overdue", filter, { limit: FIT_FETCH });
  const own = useOwnFilterText(w);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const all = useAnalytics<Overdue>("overdue", filter, { limit: ALL_LIMIT, enabled: open });
  const total = q.data?.total ?? 0;
  return (
    <Widget title={label} description={withOwn(q.data ? `${total} open past their due date` : "Open past their due date", own)} refreshing={q.isPlaceholderData} fill>
      {q.error ? <WidgetError error={q.error} /> : !q.data?.items.length ? (
        <OverdueList data={q.data} loading={q.isPending || q.isPlaceholderData} />
      ) : (
        <FitRows
          items={q.data.items}
          base={SHOWN}
          after={(n) => (total > n ? <ShowAllButton count={total} noun="overdue" onClick={() => { setShown(PAGE); setOpen(true); }} /> : null)}
        >
          {(items) => <OverdueList data={{ ...q.data!, items: [...items] }} loading={false} footer={null} />}
        </FitRows>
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

export function WorkloadWidget({ w, filter, label }: { w: DashboardWidget; filter: AnalyticsFilter; label: string }) {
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
    <Widget title={label} description={withOwn(note, own)} refreshing={q.isPlaceholderData} fill>
      {q.error ? <WidgetError error={q.error} /> : !people?.length ? (
        <WorkloadTable rows={people} loading={q.isPending || q.isPlaceholderData} />
      ) : (
        <FitRows
          items={people}
          base={SHOWN}
          after={(n) => (people.length > n ? <ShowAllButton count={people.length} noun="people" onClick={() => { setShown(PAGE); setOpen(true); }} /> : null)}
        >
          {(rows) => <WorkloadTable rows={[...rows]} loading={false} />}
        </FitRows>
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

export function FlowBody({ w, filter, label }: { w: DashboardWidget; filter: AnalyticsFilter; label: string }) {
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
export function GroupMenu({ w, onChange }: { w: DashboardWidget; onChange: (w: DashboardWidget) => void }) {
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

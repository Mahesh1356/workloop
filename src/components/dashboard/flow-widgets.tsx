"use client";

/**
 * WL-21: flow widgets — cycle time, ageing work, cumulative flow, sprint report, breakdown.
 * Each takes the widget's merged filter and asks /analytics/query for its kind.
 */

import type { ReactNode } from "react";
import { ClipRows, FIT_FETCH, FitRows } from "./fit-rows";
import Link from "@/components/app/link";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UserAvatar } from "@/components/common/user-avatar";
import { useAnalytics } from "@/components/analytics/hooks";
import { cn } from "@/lib/utils";
import { formatPlainDate } from "@/lib/shared/dates";
import type { AnalyticsFilter } from "@/lib/shared/analytics-filter";
import { BREAKDOWN_GROUPS } from "@/lib/shared/dashboard-widgets";
import { Kpi, Widget, WidgetError } from "./widgets";

/** The standard tones (globals.css), with the same values as fallbacks where they aren't defined yet. */
const BLUE = "var(--tone-blue, oklch(0.58 0.14 250))";
const YELLOW = "var(--tone-yellow, oklch(0.75 0.14 80))";
const RED = "var(--tone-red, var(--destructive))";

type ItemRef = { id: string; key: string; project_key: string; number: number; title: string; days: number };
type CycleTime = {
  count: number; not_started: number; p50: number | null; p85: number | null; p95: number | null;
  lead_p50: number | null; lead_p85: number | null; buckets: { label: string; count: number }[]; slowest: ItemRef[];
};
type Ageing = {
  total: number; p85: number | null; over_p85: number;
  items: (ItemRef & { status: string; assignee_id: string | null; assignee_name: string | null; assignee_avatar: string | null })[];
};
type Cfd = { grain: "day" | "week"; points: { date: string; todo: number; in_progress: number; done: number }[] };
type SprintRow = {
  id: string; name: string; state: "active" | "closed"; project_key: string; start: string; end: string | null;
  committed: number; committed_points: number; added: number; removed: number; done: number; done_points: number; carried_over: number;
};
type Breakdown = { group: string; total_groups: number; rows: { key: string; label: string; open: number; in_progress: number; done: number }[] };

const d1 = (v: number | null | undefined) => (v == null ? "—" : `${v}d`);
const isoDay = (ts: string) => ts.slice(0, 10);

function Empty({ children }: { children: ReactNode }) {
  return <p className="flex h-40 items-center justify-center text-center text-sm text-muted-foreground">{children}</p>;
}

function TicketLink({ i, right }: { i: ItemRef; right: ReactNode }) {
  return (
    <Link href={`/p/${i.project_key}/items/${i.number}`} className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-ui hover:bg-muted/60">
      <span className="w-14 shrink-0 truncate font-mono text-2xs text-muted-foreground sm:w-16">{i.key}</span>
      <span className="min-w-0 flex-1 truncate">{i.title}</span>
      {right}
    </Link>
  );
}

/* ------------------------------------------------------------------ cycle time */

const bucketConfig = { count: { label: "Tickets", color: "var(--chart-1)" } } satisfies ChartConfig;

export function CycleTimeWidget({ filter, label, description }: { filter: AnalyticsFilter; label: string; description: (base: ReactNode) => ReactNode }) {
  const q = useAnalytics<CycleTime>("cycle_time", filter, { limit: 5 });
  const c = q.data;
  const loading = q.isPending || q.isPlaceholderData;
  return (
    <Widget
      title={label}
      description={description(c ? `${c.count} finished tickets, from first started to done` : "From first started to done")}
      info="Percentiles: 85% of the finished tickets took this long or less. Tickets that went straight to done without being started aren't counted; lead time counts from creation."
      refreshing={q.isPlaceholderData}
    >
      {q.error ? <WidgetError error={q.error} /> : loading && !c ? <Skeleton className="h-64 w-full" /> : !c?.count ? (
        <Empty>No tickets finished after being started in this period.</Empty>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            <Kpi label="50% within" value={d1(c.p50)} loading={false} />
            <Kpi label="85% within" value={d1(c.p85)} loading={false} />
            <Kpi label="95% within" value={d1(c.p95)} loading={false} />
          </div>
          <ChartContainer config={bucketConfig} className="aspect-auto h-40 w-full">
            <BarChart data={c.buckets} margin={{ top: 4, right: 4, left: -8, bottom: 0 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" strokeOpacity={0.6} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={10} interval={0} tickMargin={6} />
              <YAxis tickLine={false} axisLine={false} width={36} allowDecimals={false} fontSize={11} />
              <ChartTooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltipContent />} />
              <Bar dataKey="count" fill="var(--color-count)" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
            </BarChart>
          </ChartContainer>
          <p className="text-xs text-muted-foreground">
            Lead time (created to done): half within {d1(c.lead_p50)}, 85% within {d1(c.lead_p85)}.
            {c.not_started ? ` ${c.not_started} went straight to done.` : null}
          </p>
          {c.slowest.length ? (
            <div>
              <p className="mb-1 text-xs font-medium text-muted-foreground">Took longest</p>
              <ul className="-mx-2">{c.slowest.map((i) => <li key={i.id}><TicketLink i={i} right={<span className="shrink-0 text-xs text-muted-foreground tabular-nums">{d1(i.days)}</span>} /></li>)}</ul>
            </div>
          ) : null}
        </div>
      )}
    </Widget>
  );
}

/* ------------------------------------------------------------------ ageing work */

export function AgeingWidget({ filter, label, description }: { filter: AnalyticsFilter; label: string; description: (base: ReactNode) => ReactNode }) {
  const q = useAnalytics<Ageing>("ageing", filter, { limit: FIT_FETCH });
  const a = q.data;
  const loading = q.isPending || q.isPlaceholderData;
  const base = a
    ? `${a.total} in progress${a.p85 != null ? ` · ${a.over_p85} older than ${d1(a.p85)}, how long 85% of finished work took` : ""}`
    : "Tickets in progress, oldest first";
  return (
    <Widget title={label} description={description(base)} refreshing={q.isPlaceholderData} fill>
      {q.error ? <WidgetError error={q.error} /> : loading && !a ? (
        <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-8 w-full" />)}</div>
      ) : !a?.items.length ? (
        <Empty>Nothing in progress.</Empty>
      ) : (
        <FitRows items={a.items} base={10}>
          {(shown) => (
        <ul className="-mx-2 divide-y">
          {shown.map((i) => {
            const late = a.p85 != null && i.days > a.p85;
            return (
              <li key={i.id} data-fit-row>
                <TicketLink
                  i={i}
                  right={
                    <>
                      <span className="hidden max-w-28 truncate text-xs text-muted-foreground md:inline">{i.status}</span>
                      <span className="hidden sm:inline-flex" title={i.assignee_name ?? "Unassigned"}>
                        <UserAvatar user={i.assignee_id ? { user_id: i.assignee_id, display_name: i.assignee_name ?? "", avatar_path: i.assignee_avatar } : null} size="xs" />
                      </span>
                      <span className={cn("w-14 shrink-0 text-right text-xs tabular-nums", late ? "font-medium" : "text-muted-foreground")} style={late ? { color: RED } : undefined} title={late ? "Older than 85% of finished work" : undefined}>
                        {d1(i.days)}
                      </span>
                    </>
                  }
                />
              </li>
            );
          })}
        </ul>
          )}
        </FitRows>
      )}
    </Widget>
  );
}

/* ------------------------------------------------------------------ cumulative flow */

const cfdConfig = {
  done: { label: "Done", color: "var(--status-done)" },
  in_progress: { label: "In progress", color: BLUE },
  todo: { label: "To do", color: "color-mix(in oklch, var(--muted-foreground) 35%, transparent)" },
} satisfies ChartConfig;

export function CfdWidget({ filter, label, description }: { filter: AnalyticsFilter; label: string; description: (base: ReactNode) => ReactNode }) {
  const q = useAnalytics<Cfd>("cfd", filter);
  const c = q.data;
  const loading = q.isPending || q.isPlaceholderData;
  const data = c?.points.map((p) => ({ ...p, label: formatPlainDate(p.date) })) ?? [];
  return (
    <Widget
      title={label}
      description={description(`Tickets in each group at the end of each ${c?.grain === "week" ? "week" : "day"}`)}
      info="Bands that stay the same width mean work flows steadily. A widening In progress band means more is started than finished."
      refreshing={q.isPlaceholderData}
    >
      {q.error ? <WidgetError error={q.error} /> : loading && !c ? <Skeleton className="h-64 w-full" /> : !data.some((p) => p.todo || p.in_progress || p.done) ? (
        <Empty>No tickets in this view.</Empty>
      ) : (
        <ChartContainer config={cfdConfig} className="aspect-auto h-64 w-full">
          <AreaChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" strokeOpacity={0.6} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} fontSize={11} />
            <YAxis tickLine={false} axisLine={false} width={40} allowDecimals={false} fontSize={11} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Area dataKey="done" stackId="1" type="monotone" stroke="var(--color-done)" fill="var(--color-done)" fillOpacity={0.85} isAnimationActive={false} />
            <Area dataKey="in_progress" stackId="1" type="monotone" stroke="var(--color-in_progress)" fill="var(--color-in_progress)" fillOpacity={0.7} isAnimationActive={false} />
            <Area dataKey="todo" stackId="1" type="monotone" stroke="var(--color-todo)" fill="var(--color-todo)" fillOpacity={1} isAnimationActive={false} />
            <ChartLegend content={<ChartLegendContent />} />
          </AreaChart>
        </ChartContainer>
      )}
    </Widget>
  );
}

/* ------------------------------------------------------------------ sprint report */

const sprintConfig = {
  committed: { label: "Committed", color: "color-mix(in oklch, var(--muted-foreground) 40%, transparent)" },
  done: { label: "Done", color: "var(--status-done)" },
  carried_over: { label: "Carried over", color: YELLOW },
} satisfies ChartConfig;

export function SprintsWidget({ filter, label, description }: { filter: AnalyticsFilter; label: string; description: (base: ReactNode) => ReactNode }) {
  const q = useAnalytics<{ sprints: SprintRow[] }>("sprints", filter, { limit: 6 });
  const rows = q.data?.sprints ?? [];
  const loading = q.isPending || q.isPlaceholderData;
  return (
    <Widget
      title={label}
      description={description("The latest sprints in view. Filter by sprint to choose others.")}
      info="Committed: in the sprint when it started. Added: joined after the start. Removed: left before the end. Carried over: still open at the end (for a running sprint, not done yet). Sprints before this update count each ticket from when it or the sprint was created."
      refreshing={q.isPlaceholderData}
    >
      {q.error ? <WidgetError error={q.error} /> : loading && !q.data ? <Skeleton className="h-64 w-full" /> : !rows.length ? (
        <Empty>No started sprints in this view.</Empty>
      ) : (
        <div className="space-y-4">
          <ChartContainer config={sprintConfig} className="aspect-auto h-52 w-full">
            <BarChart data={rows} margin={{ top: 8, right: 4, left: -8, bottom: 0 }} barGap={2} barCategoryGap="22%">
              <CartesianGrid vertical={false} strokeDasharray="3 3" strokeOpacity={0.6} />
              <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} fontSize={11} interval={0} />
              <YAxis tickLine={false} axisLine={false} width={40} allowDecimals={false} fontSize={11} />
              <ChartTooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltipContent />} />
              <Bar dataKey="committed" fill="var(--color-committed)" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
              <Bar dataKey="done" fill="var(--color-done)" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
              <Bar dataKey="carried_over" fill="var(--color-carried_over)" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
              <ChartLegend content={<ChartLegendContent />} />
            </BarChart>
          </ChartContainer>
          <div className="-mx-4 overflow-x-auto md:-mx-5">
            <Table className="min-w-[640px] text-ui">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4 md:pl-5">Sprint</TableHead>
                  <TableHead className="text-right">Committed</TableHead>
                  <TableHead className="text-right">Added</TableHead>
                  <TableHead className="text-right">Removed</TableHead>
                  <TableHead className="text-right">Done</TableHead>
                  <TableHead className="pr-4 text-right md:pr-5">Carried over</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...rows].reverse().map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="pl-4 md:pl-5">
                      <span className="font-medium">{s.name}</span>
                      <span className="ml-2 text-xs text-muted-foreground">
                        {formatPlainDate(isoDay(s.start))}{s.end ? ` – ${formatPlainDate(isoDay(s.end))}` : ""}{s.state === "active" ? " · running" : ""}
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{s.committed} <span className="text-xs text-muted-foreground">({s.committed_points} pt)</span></TableCell>
                    <TableCell className="text-right tabular-nums">{s.added}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.removed}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.done} <span className="text-xs text-muted-foreground">({s.done_points} pt)</span></TableCell>
                    <TableCell className="pr-4 text-right tabular-nums md:pr-5">{s.carried_over}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </Widget>
  );
}

/* ------------------------------------------------------------------ breakdown */

export function groupLabel(group: string | undefined, fields?: { id: string; name: string }[]) {
  if (!group) return "Status";
  if (group.startsWith("field:")) return fields?.find((f) => `field:${f.id}` === group)?.name ?? "Custom field";
  return BREAKDOWN_GROUPS.find((g) => g.value === group)?.label ?? group;
}

export function BreakdownWidget({ filter, label, group, groupName, description }: {
  filter: AnalyticsFilter; label: string; group: string; groupName: string; description: (base: ReactNode) => ReactNode;
}) {
  const q = useAnalytics<Breakdown>("breakdown", filter, { limit: 40, group });
  const b = q.data;
  const loading = q.isPending || q.isPlaceholderData;
  const max = Math.max(1, ...(b?.rows ?? []).map((r) => r.open + r.done));
  return (
    <Widget
      title={`${label} by ${groupName.toLowerCase()}`}
      description={description(b && b.total_groups > b.rows.length ? `Open now and done in the period. Top ${b.rows.length} of ${b.total_groups}.` : "Open now and done in the period")}
      refreshing={q.isPlaceholderData}
      fill
    >
      {q.error ? <WidgetError error={q.error} /> : loading && !b ? (
        <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-6 w-full" />)}</div>
      ) : !b?.rows.length ? (
        <Empty>No tickets in this view.</Empty>
      ) : (
        <ClipRows
          base={12}
          after={(hidden) => (
            <p className="flex flex-wrap items-center gap-3 pt-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full" style={{ background: BLUE }} /> Open</span>
              <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-[var(--chart-1)]" /> Done in period</span>
              {hidden ? <span className="ml-auto">{hidden} more</span> : null}
            </p>
          )}
        >
        <ul className="space-y-2">
          {b.rows.map((r) => (
            <li key={r.key} data-fit-row className="text-ui">
              <div className="mb-1 flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate">{r.label}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{r.open} open · {r.done} done</span>
              </div>
              <div className="flex h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${r.label}: ${r.open} open, ${r.done} done`}>
                <span className="h-full" style={{ width: `${(r.open / max) * 100}%`, background: BLUE }} />
                <span className="h-full bg-[var(--chart-1)]" style={{ width: `${(r.done / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
        </ClipRows>
      )}
    </Widget>
  );
}

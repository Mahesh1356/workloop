"use client";

import { StatCard } from "@/components/common/stat-card";
import Link from "@/components/app/link";
import { useState, type CSSProperties, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CalendarX2, CheckCircle2, CircleDot, Flag, Gauge, Info, Minus, PlusCircle, Timer, TrendingDown, type LucideIcon } from "lucide-react";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { PendingDot, pendingClass, pendingProps } from "@/components/common/pending";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UserAvatar } from "@/components/common/user-avatar";
import { PriorityIcon } from "@/components/common/item-meta";
import { ProjectBadge } from "@/components/projects/pickers";
import { formatPlainDate } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import type { Health, Overdue, ProjectHealth, Throughput, WorkloadRow } from "./types";

/* ------------------------------------------------------------------ frame */

export function Widget({ title, description, actions, children, className, info, refreshing }: {
  title: string; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; info?: ReactNode;
  /** New data for changed filters is loading: dim the old data and show a small spinner on this widget only. */
  refreshing?: boolean;
}) {
  return (
    <section {...pendingProps(refreshing)} className={cn("min-w-0 rounded-xl border bg-card shadow-xs", className)}>
      <header className="flex items-start gap-2 px-4 pt-4 pb-3 md:px-5">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold">
            {title}
            {info ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button type="button" className="text-muted-foreground hover:text-foreground" aria-label={`How ${title.toLowerCase()} is worked out`}>
                    <Info className="size-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent className="max-w-sm text-left leading-relaxed">{info}</TooltipContent>
              </Tooltip>
            ) : null}
            <PendingDot show={refreshing} />
          </h2>
          {description ? <p className="mt-0.5 text-xs text-muted-foreground">{description}</p> : null}
        </div>
        {actions}
      </header>
      <div className={cn("px-4 pb-4 md:px-5 md:pb-5", pendingClass(refreshing))}>{children}</div>
    </section>
  );
}

export function WidgetError({ error }: { error: Error }) {
  return <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">{error.message}</p>;
}

/* ------------------------------------------------------------------ KPIs */

export function Kpi({ label, value, sub, delta, loading, icon, tone }: {
  label: string; value: ReactNode; sub?: ReactNode; delta?: { now: number; prev: number }; loading?: boolean;
  icon?: LucideIcon; tone?: string;
}) {
  let trend: ReactNode = null;
  if (delta && !loading) {
    const d = delta.now - delta.prev;
    const Icon = d > 0 ? ArrowUpRight : d < 0 ? ArrowDownRight : Minus;
    // More done is better: up is green, down is red, the same stays grey.
    trend = (
      <span
        className={cn("inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-2xs font-medium tabular-nums", d === 0 ? "bg-muted text-muted-foreground" : "tint")}
        style={d === 0 ? undefined : ({ "--tint": d > 0 ? "var(--tone-green)" : "var(--tone-red)" } as CSSProperties)}
        title="Compared with the previous period of the same length"
      >
        <Icon className="size-3" />
        {d === 0 ? "same" : `${d > 0 ? "+" : ""}${d}`} vs previous
      </span>
    );
  }
  return (
    <StatCard
      label={label}
      value={value}
      icon={icon}
      tone={tone}
      loading={loading}
      hint={
        <>
          {trend}
          {sub}
        </>
      }
    />
  );
}

export function KpiRow({ t, loading }: { t: Throughput | undefined; loading: boolean }) {
  const x = t?.totals;
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Kpi label="Done in period" icon={CheckCircle2} tone="var(--status-done)" value={x?.done ?? 0} delta={x ? { now: x.done, prev: x.done_prev } : undefined} loading={loading} />
      <Kpi label="New tickets" icon={PlusCircle} tone="var(--tone-blue)" value={x?.created ?? 0} loading={loading} sub={x ? <span>{x.created > x.done ? "more came in than went out" : "kept up with intake"}</span> : null} />
      <Kpi label="Open now" icon={CircleDot} tone="var(--status-progress)" value={x?.open ?? 0} loading={loading} sub={x?.overdue ? <span className="font-medium text-destructive">{x.overdue} overdue</span> : <span>none overdue</span>} />
      <Kpi
        label="Avg time to done"
        icon={Timer}
        tone="var(--tone-violet)"
        value={x?.avg_cycle_days == null ? "—" : `${x.avg_cycle_days}d`}
        loading={loading}
        sub={<span>from created to done</span>}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ health */

export const HEALTH: Record<Health, { label: string; icon: typeof CheckCircle2; pill: string; dot: string }> = {
  on_track: { label: "On track", icon: CheckCircle2, pill: "tint [--tint:var(--status-done)]", dot: "bg-status-done" },
  at_risk: { label: "At risk", icon: AlertTriangle, pill: "tint [--tint:var(--status-progress)]", dot: "bg-status-progress" },
  slipping: { label: "Slipping", icon: TrendingDown, pill: "tint [--tint:var(--destructive)]", dot: "bg-destructive" },
};

export const HEALTH_RULE = (
  <>
    <b>Pace</b> = tickets finished in the last 4 weeks ÷ 4.
    <br />
    <b>With a milestone target</b> (the nearest open one): projected finish = open tickets in it ÷ pace. On track if that lands by the target, at risk if within 7 days after
    it, slipping if later, if the target has passed, or if nothing was finished lately and the target is 2 weeks away or less.
    <br />
    <b>Without one</b>: share of open tickets that are overdue. Slipping at 25% or more, at risk at 10% or more.
  </>
);

export function HealthPill({ health }: { health: Health }) {
  const h = HEALTH[health];
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2 text-xs font-medium", h.pill)}>
      <h.icon className="size-3.5" />
      {h.label}
    </span>
  );
}

export function HealthGrid({ rows, loading, limit = 6 }: { rows: ProjectHealth[] | undefined; loading: boolean; limit?: number }) {
  const [all, setAll] = useState(false);
  if (loading && !rows) {
    return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-44 rounded-lg" />)}</div>;
  }
  if (!rows?.length) return <p className="py-6 text-center text-sm text-muted-foreground">No active projects in this view.</p>;
  const counts = rows.reduce((a, r) => ({ ...a, [r.health]: (a[r.health] ?? 0) + 1 }), {} as Record<Health, number>);
  const order = Object.keys(HEALTH) as Health[];
  return (
    <div className="space-y-4">
      <div className="space-y-2" data-testid="health-summary">
        <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-muted" aria-hidden>
          {order.map((h) => (counts[h] ? <div key={h} className={HEALTH[h].dot} style={{ width: `${(counts[h] / rows.length) * 100}%` }} /> : null))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {order.map((h) => {
            const H = HEALTH[h];
            return (
              <span key={h} className={cn("inline-flex h-6 items-center gap-1.5 rounded-full border px-2 text-xs font-medium", counts[h] ? H.pill : "text-muted-foreground")}>
                <H.icon className="size-3.5" />
                {H.label}
                <b className="font-semibold tabular-nums">{counts[h] ?? 0}</b>
              </span>
            );
          })}
        </div>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {(all ? rows : rows.slice(0, limit)).map((r) => <HealthCard key={r.project.id} r={r} />)}
      </ul>
      {rows.length > limit ? (
        <Button variant="ghost" size="sm" className="w-full text-muted-foreground" onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `Show all ${rows.length} projects`}
        </Button>
      ) : null}
    </div>
  );
}

function HealthCard({ r }: { r: ProjectHealth }) {
  const H = HEALTH[r.health];
  const pct = r.total ? Math.round((r.done / r.total) * 100) : 0;
  const m = r.milestone;
  const late = !!(m && r.projected && r.projected > m.target_date);
  const pastTarget = !!(m && m.target_date < new Date().toISOString().slice(0, 10));
  const overduePct = r.open ? Math.round((r.overdue / r.open) * 100) : 0;
  return (
    <li className="relative flex flex-col overflow-hidden rounded-lg border bg-card p-3 pt-3.5" title={r.reason}>
      <span className={cn("absolute inset-x-0 top-0 h-1", H.dot)} aria-hidden />
      <div className="flex items-start gap-2.5">
        <ProjectBadge icon={r.project.icon} color={r.project.color} label={r.project.key} size="sm" />
        <div className="min-w-0 flex-1">
          <Link href={`/p/${r.project.key}`} className="block truncate text-ui font-semibold hover:underline">{r.project.name}</Link>
          <span className="font-mono text-2xs text-muted-foreground">{r.project.key}</span>
        </div>
        <HealthPill health={r.health} />
      </div>

      <div className="mt-3 min-h-[3.25rem] rounded-md bg-muted/50 px-2.5 py-2 text-xs">
        {m ? (
          <>
            <p className="flex items-center gap-1.5 font-medium"><Flag className="size-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{m.name}</span><span className="ml-auto shrink-0 text-muted-foreground tabular-nums">{m.remaining} open</span></p>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-muted-foreground">
              <span>Target <b className={cn("font-medium tabular-nums", pastTarget ? "text-destructive" : "text-foreground")}>{formatPlainDate(m.target_date)}</b></span>
              <span>{r.projected ? <>Projected <b className={cn("font-medium tabular-nums", late ? "text-destructive" : "text-success")}>{formatPlainDate(r.projected)}</b></> : "No pace to project"}</span>
            </p>
          </>
        ) : (
          <>
            <p className="flex items-center gap-1.5 font-medium"><CalendarX2 className="size-3.5 shrink-0 text-muted-foreground" />{r.overdue ? `${overduePct}% of open tickets overdue` : "Nothing overdue"}</p>
            <p className="mt-1 text-muted-foreground">No milestone target date to project against.</p>
          </>
        )}
      </div>

      <div className="mt-3 space-y-1.5">
        <div className="flex items-baseline justify-between text-2xs text-muted-foreground tabular-nums">
          <span><b className="text-xs font-semibold text-foreground">{r.done}</b> of {r.total} done</span>
          <span>{pct}%</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", H.dot)} style={{ width: `${pct}%` }} /></div>
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-1.5 text-2xs">
        <HealthStat label="Open" value={r.open} icon={CircleDot} tone="var(--status-progress)" />
        <HealthStat label="Overdue" value={r.overdue} icon={AlertTriangle} tone={r.overdue ? "var(--destructive)" : "var(--muted-foreground)"} alert={r.overdue > 0} />
        <HealthStat label="Pace / wk" value={r.pace} icon={Gauge} tone="var(--tone-blue)" />
      </dl>
    </li>
  );
}

function HealthStat({ label, value, icon: Icon, tone, alert }: { label: string; value: number; icon: LucideIcon; tone: string; alert?: boolean }) {
  return (
    <div className="rounded-md border px-2 py-1.5" style={{ "--tint": tone } as CSSProperties}>
      <dt className="flex items-center gap-1 text-muted-foreground"><Icon className="size-3" style={{ color: tone }} />{label}</dt>
      <dd className={cn("text-sm font-semibold tabular-nums", alert && "text-destructive")}>{value}</dd>
    </div>
  );
}

/* ------------------------------------------------------------------ throughput */

const throughputConfig = {
  created: { label: "New", color: "var(--tone-blue)" },
  done: { label: "Done", color: "var(--status-done)" },
} satisfies ChartConfig;

export function ThroughputChart({ t, loading }: { t: Throughput | undefined; loading: boolean }) {
  if (loading && !t) return <Skeleton className="h-64 w-full" />;
  if (!t) return null;
  const data = t.weeks.map((w) => ({ ...w, label: formatPlainDate(w.week) }));
  if (!data.some((d) => d.done || d.created)) return <p className="flex h-64 items-center justify-center text-sm text-muted-foreground">No tickets created or finished in this period.</p>;
  return (
    <ChartContainer config={throughputConfig} className="aspect-auto h-64 w-full">
      <BarChart data={data} margin={{ top: 8, right: 4, left: -20, bottom: 0 }} barGap={2} barCategoryGap="24%">
        <CartesianGrid vertical={false} strokeDasharray="3 3" strokeOpacity={0.6} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} fontSize={11} />
        <YAxis tickLine={false} axisLine={false} width={40} allowDecimals={false} fontSize={11} />
        <ChartTooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltipContent labelFormatter={(l) => `Week of ${l}`} />} />
        <Bar dataKey="created" fill="var(--color-created)" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
        <Bar dataKey="done" fill="var(--color-done)" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
        <ChartLegend content={<ChartLegendContent />} />
      </BarChart>
    </ChartContainer>
  );
}

/* ------------------------------------------------------------------ workload */

const days = (v: number | null) => (v == null ? <span className="text-muted-foreground/50">—</span> : `${v}d`);

export function WorkloadTable({ rows, loading }: { rows: WorkloadRow[] | undefined; loading: boolean }) {
  if (loading && !rows) return <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>;
  if (!rows?.length) return <p className="py-6 text-center text-sm text-muted-foreground">No assigned tickets in this view.</p>;
  const max = Math.max(1, ...rows.map((r) => r.open));
  return (
    <div className="-mx-4 overflow-x-auto md:-mx-5">
      <Table className="min-w-[720px] text-ui">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-4 md:pl-5">Person</TableHead>
            <TableHead className="w-44">Open</TableHead>
            <TableHead className="text-right">In progress</TableHead>
            <TableHead className="text-right">In review</TableHead>
            <TableHead className="text-right">Overdue</TableHead>
            <TableHead className="text-right"><HeadHint label="Days in progress" hint="Average days the open in-progress tickets have been in their current status." /></TableHead>
            <TableHead className="text-right"><HeadHint label="Days in review" hint="Average days the tickets in a review status have been waiting there." /></TableHead>
            <TableHead className="pr-4 text-right md:pr-5"><HeadHint label="Done" hint="Finished in the selected period (previous period in brackets)." /></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.user_id}>
              <TableCell className="pl-4 md:pl-5">
                <span className="flex min-w-0 items-center gap-2">
                  <UserAvatar user={r} size="sm" />
                  <Link href={`/dashboard/people/${r.user_id}`} className="truncate font-medium hover:underline" title={`Open ${r.display_name}’s 1:1 view`}>{r.display_name}</Link>
                </span>
              </TableCell>
              <TableCell>
                <span className="flex items-center gap-2">
                  <span className="w-6 text-right tabular-nums">{r.open}</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-(--chart-1)" style={{ width: `${(r.open / max) * 100}%` }} /></span>
                  {r.open_points ? <span className="w-10 text-right text-2xs text-muted-foreground tabular-nums">{r.open_points} pt</span> : <span className="w-10" />}
                </span>
              </TableCell>
              <TableCell className="text-right tabular-nums">{r.in_progress}</TableCell>
              <TableCell className="text-right tabular-nums">{r.in_review}</TableCell>
              <TableCell className="text-right tabular-nums">{r.overdue || <span className="text-muted-foreground/50">0</span>}</TableCell>
              <TableCell className="text-right tabular-nums">{days(r.avg_days_in_progress)}</TableCell>
              <TableCell className="text-right tabular-nums">{days(r.avg_days_in_review)}</TableCell>
              <TableCell className="pr-4 text-right tabular-nums md:pr-5">
                {r.done} <span className="text-xs text-muted-foreground">({r.done_prev})</span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function HeadHint({ label, hint }: { label: string; hint: string }) {
  return (
    <Tooltip>
      <TooltipTrigger className="cursor-help underline decoration-dotted decoration-muted-foreground/50 underline-offset-4">{label}</TooltipTrigger>
      <TooltipContent className="max-w-60">{hint}</TooltipContent>
    </Tooltip>
  );
}

/* ------------------------------------------------------------------ overdue */

export function OverdueList({ data, loading, showAssignee = true, footer }: {
  data: Overdue | undefined; loading: boolean; showAssignee?: boolean;
  /** Replaces the "Showing the oldest…" line, e.g. with a Show all button. */
  footer?: ReactNode;
}) {
  if (loading && !data) return <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-9 w-full" />)}</div>;
  if (!data?.items.length) {
    return (
      <div className="flex flex-col items-center gap-1.5 py-8 text-center text-sm text-muted-foreground">
        <CalendarX2 className="size-5" />
        Nothing overdue. Nice.
      </div>
    );
  }
  return (
    <div>
      <ul className="-mx-2 divide-y">
        {data.items.map((i) => (
          <li key={i.id}>
            <Link href={`/p/${i.project_key}/items/${i.number}`} className="flex items-center gap-2.5 rounded-md px-2 py-2 text-ui hover:bg-muted/60">
              <PriorityIcon priority={i.priority} className="size-3.5 shrink-0" />
              <span className="w-14 shrink-0 truncate font-mono text-2xs text-muted-foreground sm:w-16">{i.key}</span>
              <span className="min-w-0 flex-1 truncate">{i.title}</span>
              {showAssignee ? (
                <span className="hidden sm:inline-flex" title={i.assignee_name ?? "Unassigned"}>
                  <UserAvatar user={i.assignee_id ? { user_id: i.assignee_id, display_name: i.assignee_name, avatar_path: i.assignee_avatar } : null} size="xs" />
                </span>
              ) : null}
              <span className="shrink-0 text-right text-xs text-muted-foreground tabular-nums sm:w-20" title={`Due ${formatPlainDate(i.due_date, { month: "short", day: "numeric", year: "numeric" })}`}>
                {i.days_overdue}d late
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {footer !== undefined ? footer : (data.total > data.items.length ? <p className="mt-2 text-xs text-muted-foreground">Showing the oldest {data.items.length} of {data.total}.</p> : null)}
    </div>
  );
}

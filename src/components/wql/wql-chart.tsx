"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";
import { BarChart3 } from "lucide-react";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Widget, WidgetError } from "@/components/dashboard/widgets";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { usePeople } from "@/lib/client/hooks";
import { ApiClientError, get } from "@/lib/client/api";
import { formatPlainDate } from "@/lib/shared/dates";
import type { DashboardWidget } from "@/lib/shared/dashboard-widgets";
import { TIME_GROUPS, WQL_CHARTS, WQL_GROUPS, WQL_MEASURES, type GroupAnswer, type WqlChart, type WqlGroup, type WqlMeasure } from "@/lib/shared/wql/group";
import { WqlInput } from "./wql-input";
import { useValueSource, useWqlNames } from "./values";

export const DEFAULT_CHART_WQL = "statusCategory != Done";

/** A chart's settings, with defaults filled in. */
export function chartOf(w: DashboardWidget): { wql: string; by: WqlGroup; measure: WqlMeasure; chart: WqlChart; split?: WqlGroup } {
  return { wql: w.wql?.trim() || DEFAULT_CHART_WQL, by: w.by ?? "status", measure: w.measure ?? "count", chart: w.chart ?? "bar", split: w.chart === "stacked" ? (w.split ?? "status") : undefined };
}

/** One colour family: shades of the main chart colour; finished work (tone "good") in green. */
const SHADES = [100, 72, 50, 34, 22].map((p) => (p === 100 ? "var(--chart-1)" : `color-mix(in oklab, var(--chart-1) ${p}%, var(--card))`));
const colorAt = (i: number, tone?: "good" | null) => {
  return tone === "good" ? "var(--tone-green)" : SHADES[i % SHADES.length];
};

export function useWqlGroup(wql: string, by: WqlGroup, measure: WqlMeasure, split?: WqlGroup) {
  return useQuery({
    queryKey: ["wql", "group", wql, by, measure, split ?? null],
    queryFn: ({ signal }) => get<GroupAnswer>(`/wql/group?q=${encodeURIComponent(wql)}&by=${by}&measure=${measure}${split ? `&split=${split}` : ""}`, signal),
    retry: false,
    refetchInterval: 60_000,
  });
}

const unit = (m: WqlMeasure, n: number) => (m === "points" ? `${n} pt` : m === "hours" ? `${n} h` : String(n));

/** The chart itself (used by the widget and by previews). */
export function WqlChartBody({ data, chart, measure, compact }: { data: GroupAnswer; chart: WqlChart; measure: WqlMeasure; compact?: boolean }) {
  const rows = data.rows;
  const isTime = TIME_GROUPS.includes(data.group);
  if (chart === "number") {
    return (
      <div className="flex h-full min-h-20 flex-col items-start justify-center py-1">
        <span className="text-6xl font-semibold tracking-tighter tabular-nums">{unit(measure, data.total)}</span>
        <span className="mt-1 text-xs text-muted-foreground">{data.matched === 1 ? "1 ticket" : `${data.matched} tickets`}</span>
      </div>
    );
  }
  if (!rows.length) return <p className="py-6 text-center text-sm text-muted-foreground">No tickets match.</p>;
  if (chart === "table") {
    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{WQL_GROUPS.find((g) => g.value === data.group)?.label}</TableHead>
            <TableHead className="text-right">{WQL_MEASURES.find((m) => m.value === measure)?.label}</TableHead>
            {measure !== "count" && !compact ? <TableHead className="text-right">Tickets</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.key}>
              <TableCell className="max-w-0 truncate">{isTime ? formatPlainDate(r.label) : r.label}</TableCell>
              <TableCell className="text-right tabular-nums">{r.value}</TableCell>
              {measure !== "count" && !compact ? <TableCell className="text-right tabular-nums">{r.tickets}</TableCell> : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  }
  if (chart === "donut" || chart === "pie") {
    const config: ChartConfig = Object.fromEntries(rows.map((r, i) => [r.key, { label: r.label, color: colorAt(i, r.tone) }]));
    const top = rows.slice(0, 8);
    return (
      <div className="flex h-full items-center gap-5">
        <ChartContainer config={config} className="aspect-square h-40 shrink-0">
          <PieChart>
            <ChartTooltip content={<ChartTooltipContent nameKey="key" hideLabel />} />
            <Pie data={top} dataKey="value" nameKey="key" innerRadius={chart === "pie" ? 0 : "58%"} outerRadius="95%" strokeWidth={2} isAnimationActive={false}>
              {top.map((r, i) => <Cell key={r.key} fill={colorAt(i, r.tone)} />)}
            </Pie>
          </PieChart>
        </ChartContainer>
        {compact ? null : (
          <ul className="min-w-0 flex-1 space-y-1 text-xs">
            {top.map((r, i) => (
              <li key={r.key} className="flex items-center gap-2">
                <span className="size-2 shrink-0 rounded-full" style={{ background: colorAt(i, r.tone) }} />
                <span className="min-w-0 flex-1 truncate">{r.label}</span>
                <span className="tabular-nums text-muted-foreground">{r.value}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  if (chart === "column" || chart === "stacked") {
    const rowsShown = rows.slice(0, 16);
    const series = chart === "stacked" ? (data.series ?? []) : [];
    const config: ChartConfig = chart === "stacked"
      ? Object.fromEntries(series.map((p, i) => [`s${i}`, { label: p.label, color: colorAt(i, p.tone) }]))
      : { value: { label: WQL_MEASURES.find((m) => m.value === measure)?.label, color: "var(--chart-1)" } };
    const points = rowsShown.map((r) => ({
      label: isTime ? formatPlainDate(r.key) : r.label,
      ...(chart === "stacked" ? Object.fromEntries(series.map((p, i) => [`s${i}`, r.parts?.find((x) => x.key === p.key)?.value ?? 0])) : { value: r.value }),
    }));
    return (
      <div className="flex h-full min-h-0 flex-col">
        <ChartContainer config={config} className="aspect-auto min-h-40 w-full flex-1">
          <BarChart data={points} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} strokeOpacity={0.35} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={8} fontSize={11} interval="preserveStartEnd" />
            <YAxis tickLine={false} axisLine={false} width={32} allowDecimals={false} fontSize={11} />
            <ChartTooltip content={<ChartTooltipContent />} />
            {chart === "stacked"
              ? series.map((p, i) => <Bar key={p.key} dataKey={`s${i}`} stackId="a" fill={`var(--color-s${i})`} radius={i === series.length - 1 ? [6, 6, 0, 0] : 0} maxBarSize={32} isAnimationActive={false} />)
              : (
                <Bar dataKey="value" fill="var(--color-value)" radius={[6, 6, 0, 0]} maxBarSize={32} isAnimationActive={false}>
                  {rowsShown.map((r) => <Cell key={r.key} fill={r.tone === "good" ? "var(--tone-green)" : "var(--color-value)"} />)}
                </Bar>
              )}
          </BarChart>
        </ChartContainer>
        {chart === "stacked" && !compact ? (
          <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {series.map((p, i) => (
              <li key={p.key} className="flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ background: colorAt(i, p.tone) }} /> {p.label}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }
  if (chart === "line" || chart === "area") {
    const config: ChartConfig = { value: { label: WQL_MEASURES.find((m) => m.value === measure)?.label, color: "var(--chart-1)" } };
    const points = rows.map((r) => ({ label: isTime ? formatPlainDate(r.key) : r.label, value: r.value }));
    return (
      <ChartContainer config={config} className="aspect-auto h-full min-h-40 w-full">
        <AreaChart data={points} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} strokeOpacity={0.35} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} fontSize={11} />
          <YAxis tickLine={false} axisLine={false} width={36} allowDecimals={false} fontSize={11} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Area dataKey="value" type="monotone" stroke="var(--color-value)" strokeWidth={2} fill="var(--color-value)" fillOpacity={chart === "area" ? 0.18 : 0} dot={chart === "line" ? { r: 2.5 } : false} isAnimationActive={false} />
        </AreaChart>
      </ChartContainer>
    );
  }
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2">
      {rows.slice(0, compact ? 6 : 12).map((r, i) => (
        <li key={r.key} className="text-ui">
          <div className="mb-1 flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate">{isTime ? formatPlainDate(r.label) : r.label}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{unit(measure, r.value)}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${r.label}: ${r.value}`}>
            <span className="block h-full rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: colorAt(i, r.tone) }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** A dashboard / My work card: a chart of the tickets a WQL query finds. */
export function WqlChartWidget({ w, label }: { w: DashboardWidget; label: string }) {
  const c = chartOf(w);
  const res = useWqlGroup(c.wql, c.by, c.measure, c.split);
  const open = `/search?wql=${encodeURIComponent(c.wql)}`;
  const groupName = WQL_GROUPS.find((g) => g.value === c.by)?.label.toLowerCase();
  return (
    <Widget
      title={label}
      description={
        c.chart === "number" ? undefined : (
          <span className="block truncate" title={c.wql}>
            {res.data ? `${res.data.matched === 1 ? "1 ticket" : `${res.data.matched} tickets`}` : "Tickets"} · by {groupName}
          </span>
        )
      }
      refreshing={res.isFetching && !res.isLoading}
      fill
      actions={<Button asChild variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground"><Link href={open}>Open all</Link></Button>}
    >
      <div data-testid="wql-chart" className="flex min-h-0 flex-1 flex-col">
        {res.isLoading ? (
          <Skeleton className="h-full min-h-40 w-full rounded-lg" />
        ) : res.error ? (
          res.error instanceof ApiClientError && res.error.status === 400 ? (
            <p className="text-sm text-destructive">{res.error.message} Choose Customise, then the chart button, to fix it.</p>
          ) : (
            <WidgetError error={res.error} />
          )
        ) : res.data ? (
          <>
            <WqlChartBody data={res.data} chart={c.chart} measure={c.measure} compact={w.size === "s"} />
            {res.data.truncated ? <p className="mt-2 text-xs text-muted-foreground">Counted the first 5,000 of {res.data.matched} tickets. Narrow the query for exact numbers.</p> : null}
          </>
        ) : null}
      </div>
    </Widget>
  );
}

export function Pick<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Select value={value} onValueChange={(v) => onChange(v as T)}>
        <SelectTrigger className="h-8 w-full text-xs"><SelectValue /></SelectTrigger>
        <SelectContent>
          {options.map((o) => <SelectItem key={o.value} value={o.value} className="text-xs">{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Customise: the query, grouping, measure and chart type of a WQL chart. */
export function WqlChartMenu({ w, onChange }: { w: DashboardWidget; onChange: (w: DashboardWidget) => void }) {
  const names = useWqlNames();
  const { data: people } = usePeople();
  const values = useValueSource(names.data, people);
  const c = chartOf(w);
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="icon" className="size-7" aria-label="Edit the chart"><BarChart3 /></Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Edit the chart</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" className="w-[min(36rem,90vw)] space-y-3">
        <div>
          <p className="mb-2 text-sm font-medium">WQL query</p>
          <WqlInput value={c.wql} onRun={(wql) => onChange({ ...w, wql })} values={values} customFields={names.data?.custom_fields} autoFocus />
          <p className="mt-1.5 text-xs text-muted-foreground">Press Enter to save the query.</p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Pick label="Chart" value={c.chart} options={WQL_CHARTS} onChange={(chart) => onChange({ ...w, chart })} />
          <Pick label="Group by" value={c.by} options={WQL_GROUPS} onChange={(by) => onChange({ ...w, by })} />
          <Pick label="Count" value={c.measure} options={WQL_MEASURES} onChange={(measure) => onChange({ ...w, measure })} />
          {c.chart === "stacked" ? <Pick label="Split by" value={c.split ?? "status"} options={WQL_GROUPS} onChange={(split) => onChange({ ...w, split })} /> : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

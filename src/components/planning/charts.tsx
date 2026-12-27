"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { formatPlainDate } from "@/lib/shared/dates";
import type { BurndownDay, Velocity } from "./types";
import { localToday } from "./utils";

// One identity colour (ink blue) for the measured series; the reference series
// (ideal line, committed points) are recessive context in muted grey.
const burndownConfig = {
  remaining: { label: "Remaining", color: "var(--chart-1)" },
  ideal: { label: "Ideal", color: "var(--muted-foreground)" },
} satisfies ChartConfig;

export function BurndownChart({ days }: { days: BurndownDay[] }) {
  const today = localToday();
  const data = days.map((d) => ({ ...d, label: formatPlainDate(d.day) }));
  const todayLabel = days.some((d) => d.day === today) ? formatPlainDate(today) : null;
  return (
    <ChartContainer config={burndownConfig} className="aspect-auto h-64 w-full">
      <LineChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" strokeOpacity={0.6} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} fontSize={11} />
        <YAxis tickLine={false} axisLine={false} width={44} allowDecimals={false} fontSize={11} />
        {todayLabel ? <ReferenceLine x={todayLabel} stroke="var(--border)" strokeWidth={1.5} label={{ value: "Today", position: "insideTopRight", fontSize: 10, fill: "var(--muted-foreground)" }} /> : null}
        <ChartTooltip cursor={{ stroke: "var(--border)" }} content={<ChartTooltipContent indicator="line" />} />
        <Line dataKey="ideal" type="linear" stroke="var(--color-ideal)" strokeWidth={1.5} strokeDasharray="5 4" dot={false} activeDot={false} isAnimationActive={false} />
        <Line
          dataKey="remaining"
          type="monotone"
          stroke="var(--color-remaining)"
          strokeWidth={2}
          dot={{ r: 3, strokeWidth: 2, fill: "var(--background)" }}
          activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--background)" }}
          connectNulls={false}
          isAnimationActive={false}
        />
        <ChartLegend content={<ChartLegendContent />} />
      </LineChart>
    </ChartContainer>
  );
}

const velocityConfig = {
  committed: { label: "Committed", color: "color-mix(in oklch, var(--muted-foreground) 45%, transparent)" },
  completed: { label: "Completed", color: "var(--status-done)" },
} satisfies ChartConfig;

export function VelocityChart({ rows }: { rows: Velocity[] }) {
  const data = rows.map((r) => ({ name: r.name, committed: r.committed, completed: r.completed }));
  return (
    <ChartContainer config={velocityConfig} className="aspect-auto h-56 w-full">
      <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barGap={2} barCategoryGap="28%">
        <CartesianGrid vertical={false} strokeDasharray="3 3" strokeOpacity={0.6} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} fontSize={11} interval={0} tickFormatter={(v: string) => (v.length > 12 ? `${v.slice(0, 11)}…` : v)} />
        <YAxis tickLine={false} axisLine={false} width={44} allowDecimals={false} fontSize={11} />
        <ChartTooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltipContent />} />
        <Bar dataKey="committed" fill="var(--color-committed)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
        <Bar dataKey="completed" fill="var(--color-completed)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
        <ChartLegend content={<ChartLegendContent />} />
      </BarChart>
    </ChartContainer>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ArrowLeft, CheckCircle2, Hourglass, Link2Off, MessageSquare, RotateCcw, SearchCheck, ShieldAlert, Undo2, UserRound,
} from "lucide-react";
import Link from "@/components/app/link";
import { PageHeader, PageIcon } from "@/components/common/page";
import { StatCard } from "@/components/common/stat-card";
import { UserAvatar } from "@/components/common/user-avatar";
import { FilterBar } from "@/components/analytics/filter-bar";
import { useAnalyticsOptions, usePersonReport, type PersonGroup, type PersonReport } from "@/components/analytics/hooks";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useMe } from "@/lib/client/hooks";
import type { AnalyticsFilter } from "@/lib/shared/analytics-filter";
import { formatPlainDate } from "@/lib/shared/dates";
import { TONE } from "@/lib/shared/tones";

const GROUPS: { value: PersonGroup; label: string }[] = [
  { value: "sprint", label: "Sprint" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
];

const chartConfig = {
  completed: { label: "Finished", color: "var(--status-done)" },
  reopen_count: { label: "Reopened", color: "var(--tone-red, var(--destructive))" },
} satisfies ChartConfig;

const WITH_YEAR: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
const days = (n: number | null | undefined) => (n == null ? "–" : `${n} ${n === 1 ? "day" : "days"}`);

/** One person's work for 1:1s and reviews (WL-14). `id` is a user id, or "me". */
export function PersonView({ id }: { id: string }) {
  const router = useRouter();
  const { data: me } = useMe();
  const userId = id === "me" ? (me?.user.user_id ?? null) : id;
  const options = useAnalyticsOptions();
  const [group, setGroup] = useState<PersonGroup>("month");
  const [filter, setFilter] = useState<AnalyticsFilter>({ range: { preset: "12m" }, where: [] });
  const q = usePersonReport(userId, group, filter);
  const r = q.data;
  const status = (q.error as { status?: number } | null)?.status;

  const people = options.data?.people ?? [];
  const isMe = !!me && userId === me.user.user_id;
  const name = r?.person?.display_name ?? (isMe ? "You" : "Person");

  return (
    <>
      <PageHeader
        contained
        stackUntil="lg"
        icon={r?.person ? <UserAvatar user={r.person} size="md" /> : <PageIcon icon={UserRound} />}
        title={q.isPending && !r ? <Skeleton className="h-6 w-40" /> : isMe ? `Your work` : name}
        description={r ? `For 1:1s and reviews · ${formatPlainDate(r.from, WITH_YEAR)} – ${formatPlainDate(r.to, WITH_YEAR)}` : "For 1:1s and reviews"}
        actions={
          <>
            <Button variant="ghost" size="sm" asChild><Link href="/dashboard"><ArrowLeft /> Dashboard</Link></Button>
            {people.length > 1 ? (
              <Select value={userId ?? undefined} onValueChange={(v) => router.push(`/dashboard/people/${me && v === me.user.user_id ? "me" : v}`)}>
                <SelectTrigger size="sm" className="w-48" aria-label="Person"><SelectValue placeholder="Pick a person" /></SelectTrigger>
                <SelectContent>
                  {people.map((p) => (
                    <SelectItem key={p.user_id} value={p.user_id}>
                      <UserAvatar user={p} size="xs" /> {p.display_name}{me && p.user_id === me.user.user_id ? " (you)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            <ToggleGroup type="single" variant="outline" size="sm" value={group} onValueChange={(v) => v && setGroup(v as PersonGroup)} aria-label="Group by">
              {GROUPS.map((g) => <ToggleGroupItem key={g.value} value={g.value} className="px-2.5 text-xs">{g.label}</ToggleGroupItem>)}
            </ToggleGroup>
          </>
        }
      />
      <div className="page-width space-y-4 px-4 py-4 md:px-6 md:py-6">
        {status === 403 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border bg-card px-6 py-12 text-center">
            <ShieldAlert className="size-6 text-muted-foreground" />
            <p className="font-medium">You can’t see this person’s numbers</p>
            <p className="max-w-md text-sm text-muted-foreground">Your role lets you see your own work{people.length > 1 ? " and the people in the list above" : ""}. Ask an admin if you need more.</p>
            <Button variant="outline" size="sm" asChild><Link href="/dashboard/people/me">See your own</Link></Button>
          </div>
        ) : q.error ? (
          <p className="rounded-lg border border-destructive/30 px-3 py-2 text-sm text-destructive">Couldn’t load these numbers. Try again in a moment.</p>
        ) : (
          <>
            <FilterBar value={filter} onChange={setFilter} showSaved />
            <p className="rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              These counts show what happened, not how well someone works. Use them to start a conversation, never to compare or rank people.
            </p>
            <Summary r={r} loading={q.isPending} />
            <Periods r={r} group={group} loading={q.isPending || q.isPlaceholderData} />
            <Lists r={r} loading={q.isPending} />
          </>
        )}
      </div>
    </>
  );
}

function Summary({ r, loading }: { r?: PersonReport; loading: boolean }) {
  const s = r?.summary;
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <StatCard label="Finished" icon={CheckCircle2} tone={TONE.success} loading={loading} value={s?.finished ?? 0}
        hint={s?.finished_points ? `${s.finished_points} points` : "Moved to done while theirs"} />
      <StatCard label="Reviewed" icon={SearchCheck} tone={TONE.neutral} loading={loading} value={s?.reviewed ?? 0}
        hint="Others’ tickets they moved out of review" />
      <StatCard label="Comments" icon={MessageSquare} tone={TONE.neutral} loading={loading} value={s?.comments ?? 0}
        hint={s ? `On ${s.commented_tickets} ${s.commented_tickets === 1 ? "ticket" : "tickets"}` : undefined} />
      <StatCard label="Carried over" icon={Undo2} tone={s?.carried_over ? TONE.warning : TONE.neutral} loading={loading} value={s?.carried_over ?? 0}
        hint="Still open when a sprint closed" />
      <StatCard label="Reopened" icon={RotateCcw} tone={s?.reopened_tickets ? TONE.danger : TONE.neutral} loading={loading} value={s?.reopened_tickets ?? 0}
        hint={s ? `${s.reopen_count} ${s.reopen_count === 1 ? "reopen" : "reopens"} in all` : undefined} />
      <StatCard label="Waited in review" icon={Hourglass} tone={s?.review_wait_days ? TONE.warning : TONE.neutral} loading={loading} value={days(s?.review_wait_days)}
        hint={s?.review_wait_tickets ? `${s.review_wait_tickets} tickets, typically ${days(s.review_wait_median)}` : "Time their tickets sat in review"} />
      <StatCard label="Blocked by others" icon={Link2Off} tone={s?.blocked_days ? TONE.danger : TONE.neutral} loading={loading} value={days(s?.blocked_days)}
        hint={s?.blocked_tickets ? `${s.blocked_tickets} tickets waited on someone else’s` : "Waiting on someone else’s ticket"} />
    </div>
  );
}

function Periods({ r, group, loading }: { r?: PersonReport; group: PersonGroup; loading: boolean }) {
  const rows = r?.periods ?? [];
  const noun = group === "sprint" ? "Sprint" : group === "month" ? "Month" : "Year";
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 shadow-(--card-shadow)" aria-label={`By ${noun.toLowerCase()}`}>
      <div>
        <h2 className="text-sm font-semibold">By {noun.toLowerCase()}</h2>
        <p className="text-xs text-muted-foreground">
          {group === "sprint" ? "Sprints in the range that had their tickets in them." : "Each period in the range."} Reopened counts each time a done ticket was opened again.
        </p>
      </div>
      {loading && !r ? <Skeleton className="h-56" /> : rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{group === "sprint" ? "No sprints with their tickets in this range." : "Nothing in this range."}</p>
      ) : (
        <>
          {rows.length > 1 ? (
            <ChartContainer config={chartConfig} className="h-48 w-full">
              <BarChart data={rows} margin={{ left: -16, right: 8, top: 8 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} interval="preserveStartEnd" />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={11} width={40} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <ChartLegend content={<ChartLegendContent />} />
                <Bar dataKey="completed" fill="var(--color-completed)" radius={[3, 3, 0, 0]} maxBarSize={22} isAnimationActive={false} />
                <Bar dataKey="reopen_count" fill="var(--color-reopen_count)" radius={[3, 3, 0, 0]} maxBarSize={22} isAnimationActive={false} />
              </BarChart>
            </ChartContainer>
          ) : null}
          <div className="-mx-4 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">{noun}</TableHead>
                  <TableHead className="text-right">Worked on</TableHead>
                  <TableHead className="text-right">Finished</TableHead>
                  <TableHead className="text-right">Points</TableHead>
                  <TableHead className="text-right">Reopened tickets</TableHead>
                  <TableHead className="text-right">Reopens</TableHead>
                  <TableHead className="pr-4 text-right">Carried over</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...rows].reverse().map((p) => (
                  <TableRow key={p.key}>
                    <TableCell className="pl-4 font-medium">
                      {p.label}
                      {p.project_key ? <span className="ml-1.5 text-xs text-muted-foreground">{p.project_key}{p.state === "active" ? " · running" : ""}</span> : null}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{p.worked_on}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.completed}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.points}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.reopened_tickets}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.reopen_count}</TableCell>
                    <TableCell className="pr-4 text-right tabular-nums">{p.carried_over}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </section>
  );
}

type Row = { id: string; key: string; title: string; project_key: string; number: number; right: string };

function TicketList({ rows, empty }: { rows: Row[]; empty: string }) {
  if (rows.length === 0) return <p className="py-8 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y">
      {rows.map((t) => (
        <li key={t.id}>
          <Link href={`/p/${t.project_key}/items/${t.number}`} className="flex items-center gap-2.5 px-1 py-2 text-ui hover:bg-muted/60">
            <span className="w-20 shrink-0 font-mono text-xs text-muted-foreground">{t.key}</span>
            <span className="min-w-0 flex-1 truncate">{t.title}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{t.right}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Lists({ r, loading }: { r?: PersonReport; loading: boolean }) {
  if (loading && !r) return <Skeleton className="h-64" />;
  if (!r) return null;
  return (
    <section className="rounded-xl border bg-card p-4 shadow-(--card-shadow)">
      <Tabs defaultValue="finished">
        <TabsList className="mb-2 flex-wrap">
          <TabsTrigger value="finished">Finished ({r.summary.finished})</TabsTrigger>
          <TabsTrigger value="reopened">Reopened ({r.summary.reopened_tickets})</TabsTrigger>
          <TabsTrigger value="carried">Carried over ({r.summary.carried_over})</TabsTrigger>
          <TabsTrigger value="waiting">Waited longest</TabsTrigger>
        </TabsList>
        <TabsContent value="finished">
          <TicketList empty="Nothing finished in this range."
            rows={r.finished_items.map((t) => ({ ...t, right: `${t.points ? `${t.points} pt · ` : ""}${formatPlainDate(t.at.slice(0, 10))}` }))} />
        </TabsContent>
        <TabsContent value="reopened">
          <TicketList empty="No tickets were reopened. 🎉"
            rows={r.reopened_items.map((t) => ({ ...t, right: `${t.count}× · last ${formatPlainDate(t.at.slice(0, 10))}` }))} />
        </TabsContent>
        <TabsContent value="carried">
          <TicketList empty="Nothing was carried over."
            rows={r.carried_items.map((t) => ({ ...t, right: t.sprint }))} />
        </TabsContent>
        <TabsContent value="waiting">
          <TicketList empty="Nothing waited on others."
            rows={r.waiting_items.map((t) => ({
              ...t,
              right: [t.review_days ? `${days(t.review_days)} in review` : "", t.blocked_days ? `${days(t.blocked_days)} blocked` : ""].filter(Boolean).join(" · "),
            }))} />
        </TabsContent>
      </Tabs>
      {r.finished_items.length >= 50 ? <p className="mt-2 text-xs text-muted-foreground">Showing the latest 50. Narrow the dates to see others.</p> : null}
    </section>
  );
}

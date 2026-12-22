"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Cell, Label as ChartLabel, Pie, PieChart } from "recharts";
import {
  AlertTriangle, CalendarClock, CheckCircle2, CircleDashed, CircleDot, Flag, Gauge, History, Kanban, ListTodo, Plus, Settings, Target, Timer, Zap,
} from "lucide-react";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { UserAvatar } from "@/components/common/user-avatar";
import { useCreateDialogs } from "@/components/app/shell/create-dialogs";
import { useItemSheet } from "@/components/items/item-sheet";
import { usePeople } from "@/lib/client/hooks";
import { formatPlainDate, relativeTime, todayUtc } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { describeActivity, makeLookup } from "./activity";
import { canEdit, useProjectActivity, type ProjectDetail, type ProjectSummaryPayload } from "./hooks";
import { ProjectBadge } from "./pickers";

// ---------------------------------------------------------------------------
// Header
// ---------------------------------------------------------------------------
export function OverviewHeader({ detail }: { detail: ProjectDetail }) {
  const p = detail.project;
  const create = useCreateDialogs();
  const people = detail.members.filter((m) => m.user).slice(0, 5);
  const extra = detail.members.length - people.length;
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-start gap-4">
        <ProjectBadge icon={p.icon} color={p.color} label={p.key} size="xl" />
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold tracking-tight">{p.name}</h1>
          <p className="mt-0.5 line-clamp-2 max-w-2xl text-sm text-muted-foreground">{p.description || "No description yet."}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
            <span className="font-mono">{p.key}</span>
            <Badge variant="outline" className="h-5 gap-1 rounded-md px-1.5 text-[11px] capitalize">
              {p.method === "scrum" ? <Zap className="size-3" /> : <Kanban className="size-3" />} {p.method}
            </Badge>
            <span className="capitalize">{p.visibility === "private" ? "Private" : "Workspace"}</span>
            {detail.lead ? (
              <span className="flex items-center gap-1.5">
                <UserAvatar user={detail.lead} size="xs" /> Lead: <span className="text-foreground">{detail.lead.display_name}</span>
              </span>
            ) : null}
            <span className="flex items-center">
              <span className="flex -space-x-1.5">
                {people.map((m) => (
                  <Tooltip key={m.id}>
                    <TooltipTrigger asChild>
                      <span><UserAvatar user={m.user} size="xs" className="ring-2 ring-background" /></span>
                    </TooltipTrigger>
                    <TooltipContent>{m.user!.display_name} · {m.role}</TooltipContent>
                  </Tooltip>
                ))}
              </span>
              {extra > 0 ? <span className="ml-1.5">+{extra}</span> : null}
            </span>
          </div>
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        {detail.my_role === "admin" ? (
          <Button asChild size="sm" variant="outline">
            <Link href={`/p/${p.key}/settings`}><Settings /> Settings</Link>
          </Button>
        ) : null}
        {canEdit(detail.my_role) ? (
          <Button size="sm" onClick={() => create.open("item", { projectKey: p.key })}>
            <Plus /> New ticket
          </Button>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Stat cards
// ---------------------------------------------------------------------------
export function StatCards({ s, showPoints }: { s: ProjectSummaryPayload["summary"]; showPoints: boolean }) {
  const open = s.todo + s.in_progress;
  const pts = s.points_total ? Math.round((s.points_done / s.points_total) * 100) : 0;
  const items = [
    { label: "Open", value: open, icon: CircleDashed, tone: "text-slate-500", hint: `${s.todo} not started` },
    { label: "In progress", value: s.in_progress, icon: CircleDot, tone: "text-amber-500", hint: open ? `${Math.round((s.in_progress / open) * 100)}% of open work` : "Nothing started" },
    { label: "Done", value: s.done, icon: CheckCircle2, tone: "text-emerald-500", hint: s.total ? `${Math.round((s.done / s.total) * 100)}% of all tickets` : "—" },
    { label: "Blocked", value: s.blocked, icon: AlertTriangle, tone: "text-rose-500", hint: s.blocked ? "Needs attention" : "All clear", alert: s.blocked > 0 },
    { label: "Overdue", value: s.overdue, icon: CalendarClock, tone: "text-orange-500", hint: s.overdue ? "Past their due date" : "On schedule", alert: s.overdue > 0 },
    ...(showPoints
      ? [{ label: "Points done", value: `${s.points_done}/${s.points_total}`, icon: Gauge, tone: "text-indigo-500", hint: `${pts}% of estimated work` }]
      : [{ label: "Total", value: s.total, icon: ListTodo, tone: "text-indigo-500", hint: "Tickets in this project" }]),
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      {items.map((it) => (
        <div key={it.label} className={cn("rounded-xl border bg-card p-3.5 shadow-xs", it.alert && "border-rose-500/30 bg-rose-500/[0.03]")}>
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            {it.label}
            <it.icon className={cn("size-4", it.tone)} />
          </div>
          <div className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">{it.value}</div>
          <div className="mt-0.5 truncate text-xs text-muted-foreground">{it.hint}</div>
        </div>
      ))}
    </div>
  );
}

export function StatCardsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-[98px] rounded-xl" />)}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Status donut
// ---------------------------------------------------------------------------
export function StatusChart({ data }: { data: ProjectSummaryPayload["by_status"] }) {
  const total = data.reduce((n, d) => n + d.count, 0);
  const config = useMemo(
    () => Object.fromEntries(data.map((d) => [d.status_id, { label: d.name, color: d.color ?? "#94a3b8" }])) satisfies ChartConfig,
    [data],
  );
  const rows = data.map((d) => ({ ...d, fill: d.color ?? "#94a3b8", key: d.status_id }));
  return (
    <Card className="gap-4 py-5">
      <CardHeader className="px-5">
        <CardTitle className="text-sm">Tickets by status</CardTitle>
        <CardDescription>Where work sits right now</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-center gap-5 px-5 sm:flex-row">
        <ChartContainer config={config} className="aspect-square h-40 shrink-0">
          <PieChart>
            <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel nameKey="key" />} />
            <Pie data={total ? rows : [{ key: "empty", count: 1, fill: "var(--muted)" }]} dataKey="count" nameKey="key" innerRadius={48} outerRadius={70} strokeWidth={2} stroke="var(--card)" paddingAngle={total ? 1.5 : 0}>
              {(total ? rows : [{ fill: "var(--muted)" }]).map((r, i) => <Cell key={i} fill={r.fill} />)}
              <ChartLabel
                content={({ viewBox }) =>
                  viewBox && "cx" in viewBox ? (
                    <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle">
                      <tspan x={viewBox.cx} y={viewBox.cy} className="fill-foreground text-2xl font-semibold">{total}</tspan>
                      <tspan x={viewBox.cx} y={(viewBox.cy ?? 0) + 18} className="fill-muted-foreground text-[11px]">tickets</tspan>
                    </text>
                  ) : null
                }
              />
            </Pie>
          </PieChart>
        </ChartContainer>
        <ul className="w-full min-w-0 space-y-1.5">
          {data.map((d) => (
            <li key={d.status_id} className="flex items-center gap-2 text-sm">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: d.color ?? "#94a3b8" }} />
              <span className="min-w-0 flex-1 truncate">{d.name}</span>
              <span className="text-muted-foreground tabular-nums">{d.count}</span>
              <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">{total ? Math.round((d.count / total) * 100) : 0}%</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Active sprint
// ---------------------------------------------------------------------------
function daysBetween(aIso: string, bIso: string) {
  return Math.round((new Date(bIso).getTime() - new Date(aIso).getTime()) / 86_400_000);
}

export function ActiveSprintCard({ sprint, projectKey, estimates }: { sprint: ProjectSummaryPayload["active_sprint"]; projectKey: string; estimates: boolean }) {
  if (!sprint) {
    return (
      <Card className="gap-3 py-5">
        <CardHeader className="px-5">
          <CardTitle className="flex items-center gap-2 text-sm"><Zap className="size-4 text-muted-foreground" /> Active sprint</CardTitle>
          <CardDescription>No sprint is running. Plan one from the backlog and start it when the team is ready.</CardDescription>
        </CardHeader>
        <CardContent className="px-5">
          <Button asChild size="sm" variant="outline"><Link href={`/p/${projectKey}/backlog`}><ListTodo /> Open backlog</Link></Button>
        </CardContent>
      </Card>
    );
  }
  const live = sprint.live;
  const usePoints = estimates && live.points_total > 0;
  const done = usePoints ? live.points_done : live.done;
  const total = usePoints ? live.points_total : live.total;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const now = new Date().toISOString();
  const totalDays = sprint.start_at && sprint.end_at ? Math.max(daysBetween(sprint.start_at, sprint.end_at), 1) : null;
  const left = sprint.end_at ? daysBetween(now, sprint.end_at) : null;
  const elapsedPct = totalDays && sprint.start_at ? Math.min(100, Math.max(0, Math.round((daysBetween(sprint.start_at, now) / totalDays) * 100))) : null;
  const behind = elapsedPct != null && pct + 10 < elapsedPct;
  return (
    <Card className="gap-4 py-5">
      <CardHeader className="px-5">
        <CardTitle className="flex items-center gap-2 text-sm"><Zap className="size-4 text-amber-500" /> {sprint.name}</CardTitle>
        <CardDescription className="line-clamp-1">{sprint.goal || "No sprint goal"}</CardDescription>
        <CardAction>
          <Button asChild size="xs" variant="ghost"><Link href={`/p/${projectKey}/sprints`}>View</Link></Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4 px-5">
        <div className="flex items-end justify-between gap-4">
          <div>
            <div className="text-3xl font-semibold tracking-tight tabular-nums">{pct}%</div>
            <div className="text-xs text-muted-foreground">{done} of {total} {usePoints ? "points" : "tickets"} done</div>
          </div>
          <div className="text-right text-xs text-muted-foreground">
            {left != null ? (
              <div className={cn("flex items-center justify-end gap-1 font-medium", left < 0 ? "text-rose-500" : left <= 2 ? "text-amber-600" : "text-foreground")}>
                <Timer className="size-3.5" /> {left < 0 ? `${-left}d over` : left === 0 ? "Ends today" : `${left}d left`}
              </div>
            ) : null}
            {sprint.start_at && sprint.end_at ? <div className="mt-0.5">{formatPlainDate(sprint.start_at.slice(0, 10))} – {formatPlainDate(sprint.end_at.slice(0, 10))}</div> : null}
          </div>
        </div>
        <div className="space-y-1.5">
          <Progress value={pct} className="h-2" />
          {elapsedPct != null ? (
            <div className="relative h-1">
              <span className="absolute -top-3.5 h-3 w-px bg-foreground/40" style={{ left: `${elapsedPct}%` }} title="Time elapsed" />
            </div>
          ) : null}
          <div className="flex justify-between text-[11px] text-muted-foreground">
            <span>{live.done}/{live.total} tickets</span>
            {behind ? <span className="text-amber-600">Behind schedule</span> : elapsedPct != null ? <span>{elapsedPct}% of time used</span> : null}
          </div>
        </div>
        {sprint.capacity_points ? (
          <div className="text-xs text-muted-foreground">Capacity {sprint.capacity_points} pts · committed {live.points_total} pts</div>
        ) : null}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Milestones
// ---------------------------------------------------------------------------
export function MilestonesCard({ milestones, projectKey }: { milestones: ProjectSummaryPayload["milestones"]; projectKey: string }) {
  const today = todayUtc();
  return (
    <Card className="gap-4 py-5">
      <CardHeader className="px-5">
        <CardTitle className="flex items-center gap-2 text-sm"><Flag className="size-4 text-muted-foreground" /> Milestones</CardTitle>
        <CardDescription>Progress toward target dates</CardDescription>
        <CardAction>
          <Button asChild size="xs" variant="ghost"><Link href={`/p/${projectKey}/milestones`}>All</Link></Button>
        </CardAction>
      </CardHeader>
      <CardContent className="px-5">
        {milestones.length === 0 ? (
          <div className="flex items-center gap-3 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            <Target className="size-5 shrink-0" />
            <span>No milestones yet. Group epics and tickets into releases with target dates.</span>
          </div>
        ) : (
          <ul className="space-y-4">
            {milestones.map((m) => {
              const pct = m.total ? Math.round((m.done / m.total) * 100) : 0;
              const late = m.state === "open" && m.target_date && m.target_date < today;
              return (
                <li key={m.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      {m.state === "done" ? <CheckCircle2 className="size-4 shrink-0 text-emerald-500" /> : <Flag className="size-4 shrink-0 text-muted-foreground" />}
                      <span className="truncate font-medium">{m.name}</span>
                    </span>
                    <span className={cn("shrink-0 text-xs tabular-nums", late ? "font-medium text-rose-500" : "text-muted-foreground")}>
                      {m.target_date ? `${late ? "Overdue · " : ""}${formatPlainDate(m.target_date)}` : "No date"}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Progress value={pct} className="h-1.5 flex-1" />
                    <span className="w-24 text-right text-xs text-muted-foreground tabular-nums">{m.done}/{m.total} · {pct}%</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Workload
// ---------------------------------------------------------------------------
export function WorkloadCard({ workload, estimates }: { workload: ProjectSummaryPayload["workload"]; estimates: boolean }) {
  const rows = workload.filter((w) => w.todo + w.in_progress > 0);
  const max = Math.max(1, ...rows.map((w) => w.todo + w.in_progress));
  return (
    <Card className="gap-4 py-5">
      <CardHeader className="px-5">
        <CardTitle className="text-sm">Workload</CardTitle>
        <CardDescription>Open tickets per person</CardDescription>
      </CardHeader>
      <CardContent className="px-5">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No open work assigned yet.</p>
        ) : (
          <ul className="space-y-3">
            {rows.map((w) => {
              const open = w.todo + w.in_progress;
              return (
                <li key={w.assignee_id ?? "none"} className="flex items-center gap-3">
                  <UserAvatar user={w.assignee_id ? { user_id: w.assignee_id, display_name: w.display_name, avatar_path: w.avatar_path } : null} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className={cn("truncate", !w.assignee_id && "text-muted-foreground")}>{w.assignee_id ? (w.display_name ?? "Unknown") : "Unassigned"}</span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {open}{estimates && w.open_points ? ` · ${w.open_points} pts` : ""}
                      </span>
                    </div>
                    <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-muted" style={{ width: `${Math.max(12, (open / max) * 100)}%` }}>
                      <span className="h-full bg-amber-500" style={{ width: `${(w.in_progress / open) * 100}%` }} title={`${w.in_progress} in progress`} />
                      <span className="h-full bg-slate-400/70" style={{ width: `${(w.todo / open) * 100}%` }} title={`${w.todo} to do`} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {rows.length ? (
          <div className="mt-4 flex gap-4 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-amber-500" /> In progress</span>
            <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-slate-400/70" /> To do</span>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Activity feed
// ---------------------------------------------------------------------------
export function ActivityFeed({ detail }: { detail: ProjectDetail }) {
  const key = detail.project.key;
  const { data, isPending, fetchNextPage, hasNextPage, isFetchingNextPage } = useProjectActivity(key);
  const { data: people = [] } = usePeople();
  const sheet = useItemSheet();
  const lookup = useMemo(() => makeLookup(detail, people), [detail, people]);
  const rows = data?.pages.flatMap((p) => p.activity) ?? [];
  return (
    <Card className="gap-4 py-5">
      <CardHeader className="px-5">
        <CardTitle className="flex items-center gap-2 text-sm"><History className="size-4 text-muted-foreground" /> Recent activity</CardTitle>
      </CardHeader>
      <CardContent className="px-5">
        {isPending ? (
          <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-8" />)}</div>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing has happened here yet.</p>
        ) : (
          <ol className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[11px] before:w-px before:bg-border">
            {rows.map((a) => {
              const d = describeActivity(a, lookup);
              return (
                <li key={a.id} className="relative flex gap-3 text-sm">
                  <UserAvatar user={a.actor_id ? { user_id: a.actor_id, display_name: a.actor_name, avatar_path: a.actor_avatar } : null} size="sm" className="ring-4 ring-card" />
                  <div className="min-w-0 flex-1 leading-6">
                    <span className="font-medium">{a.actor_name ?? "System"}</span>{" "}
                    <span className="text-muted-foreground">{d.text}</span>{" "}
                    {d.itemKey ? (
                      <button type="button" onClick={() => sheet.open(key, a.item_number!)} className="inline font-medium hover:underline">
                        <span className="font-mono text-xs text-muted-foreground">{d.itemKey}</span> {d.itemTitle}
                      </button>
                    ) : null}
                    <div className="text-xs text-muted-foreground" title={new Date(a.created_at).toLocaleString()}>{relativeTime(a.created_at)}</div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {hasNextPage ? (
          <Button variant="ghost" size="sm" className="mt-3 w-full" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
            {isFetchingNextPage ? "Loading…" : "Show more"}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Empty project
// ---------------------------------------------------------------------------
export function EmptyProject({ detail }: { detail: ProjectDetail }) {
  const create = useCreateDialogs();
  const p = detail.project;
  const editable = canEdit(detail.my_role);
  const steps = [
    { icon: Plus, title: "Create tickets", text: "Capture stories, tasks and bugs.", done: false },
    p.method === "scrum"
      ? { icon: Zap, title: "Plan a sprint", text: `Pull work into a ${p.sprint_days}-day sprint from the backlog.`, done: false }
      : { icon: Kanban, title: "Work the board", text: "Drag tickets across columns as they move.", done: false },
    { icon: Flag, title: "Set milestones", text: "Track releases against target dates.", done: false },
  ];
  return (
    <Empty className="border bg-gradient-to-b from-muted/40 to-transparent">
      <EmptyHeader className="max-w-md">
        <EmptyMedia>
          <ProjectBadge icon={p.icon} color={p.color} label={p.key} size="xl" />
        </EmptyMedia>
        <EmptyTitle className="text-lg">Welcome to {p.name}</EmptyTitle>
        <EmptyDescription>
          {editable ? "This project is empty. Create the first ticket and it will show up on the board and in these stats." : "No tickets yet. They'll show up here as the team adds them."}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="max-w-2xl">
        {editable ? (
          <Button onClick={() => create.open("item", { projectKey: p.key })}>
            <Plus /> Create your first ticket
          </Button>
        ) : null}
        <div className="mt-4 grid w-full gap-3 text-left sm:grid-cols-3">
          {steps.map((s, i) => (
            <div key={s.title} className="rounded-lg border bg-card p-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <span className="flex size-5 items-center justify-center rounded-full bg-primary/10 text-[11px] text-primary">{i + 1}</span>
                {s.title}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{s.text}</p>
            </div>
          ))}
        </div>
      </EmptyContent>
    </Empty>
  );
}


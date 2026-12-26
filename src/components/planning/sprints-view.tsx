"use client";

import { useState, type CSSProperties } from "react";
import Link from "@/components/app/link";
import { startActionToast } from "@/lib/client/action-toast";
import { pendingClass, pendingProps } from "@/components/common/pending";
import { BarChart3, CalendarRange, CheckCircle2, CircleDot, Clock, MoreHorizontal, Pencil, Play, Plus, Target, Trash2, TriangleAlert, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ViewHeader } from "@/components/common/page";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { SprintsSkeleton } from "@/components/app/skeletons";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { cn } from "@/lib/utils";
import { progressColor, timeUsedPct } from "@/lib/shared/progress-tone";
import { BurndownChart, VelocityChart } from "./charts";
import { errorText, useBurndown, useDeleteSprint, useSprints } from "./hooks";
import { CompleteSprintDialog, SprintFormDialog, StartSprintDialog } from "./sprint-dialogs";
import { canEdit, type SprintWithTotals, type Velocity } from "./types";
import { dayDiff, localToday, pct, sprintDay, sprintRange, sprintTimeLeft } from "./utils";

type DialogState = { kind: "edit" | "start" | "complete" | "delete"; sprint: SprintWithTotals } | { kind: "create" } | null;

export function SprintsView({ projectKey }: { projectKey: string }) {
  const q = useSprints(projectKey);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const remove = useDeleteSprint(projectKey);

  const data = q.data;
  const sprints = data?.sprints ?? [];
  const editable = canEdit(data?.project.my_role);
  const fallback = sprints.find((s) => s.state === "active") ?? sprints.find((s) => s.state === "closed") ?? sprints[0];
  const selected = sprints.find((s) => s.id === selectedId) ?? fallback;

  if (q.isLoading && !data) return <SprintsSkeleton />;
  if (q.error && !data) {
    return (
      <Empty className="m-6 border">
        <EmptyHeader>
          <EmptyMedia variant="icon"><TriangleAlert /></EmptyMedia>
          <EmptyTitle>Couldn&apos;t load sprints</EmptyTitle>
          <EmptyDescription>{errorText(q.error)}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent><Button variant="outline" onClick={() => q.refetch()}>Try again</Button></EmptyContent>
      </Empty>
    );
  }
  if (!data) return null;

  const groups: { title: string; rows: SprintWithTotals[] }[] = [
    { title: "Active", rows: sprints.filter((s) => s.state === "active") },
    { title: "Planned", rows: sprints.filter((s) => s.state === "planned") },
    { title: "Completed", rows: sprints.filter((s) => s.state === "closed") },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <ViewHeader
        icon={Zap}
        title="Sprints"
        meta={<span>{sprints.length} total · {groups[1]!.rows.length} planned · {groups[2]!.rows.length} completed</span>}
        actions={
          <>
            <Button asChild size="sm" variant="outline" className="h-8"><Link href={`/p/${projectKey}/backlog`}>Plan in backlog</Link></Button>
            {editable ? <Button size="sm" className="h-8" onClick={() => setDialog({ kind: "create" })}><Plus className="size-3.5" /> New sprint</Button> : null}
          </>
        }
      />

      {data.project.method === "kanban" ? (
        <p className="mx-4 mt-4 rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground md:mx-6">This is a Kanban project. Sprints are optional; the board shows all open work.</p>
      ) : null}

      {!sprints.length ? (
        <Empty className="m-4 border md:m-6">
          <EmptyHeader>
            <EmptyMedia variant="icon"><Zap /></EmptyMedia>
            <EmptyTitle>No sprints yet</EmptyTitle>
            <EmptyDescription>A sprint is a short, fixed time box (usually 1–2 weeks) with a goal. Create one, pull tickets in from the backlog, then start it.</EmptyDescription>
          </EmptyHeader>
          {editable ? <EmptyContent><Button onClick={() => setDialog({ kind: "create" })}><Plus className="size-4" /> Create a sprint</Button></EmptyContent> : null}
        </Empty>
      ) : (
        <div className="mx-auto grid w-full max-w-7xl gap-4 px-3 py-4 md:px-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex min-w-0 flex-col gap-4">
            {selected ? <SprintDetail sprint={selected} editable={editable} onAction={(kind) => setDialog({ kind, sprint: selected })} /> : null}
            <VelocityCard rows={data.velocity} />
          </div>
          <aside className="flex flex-col gap-4 lg:order-none">
            {groups.map((g) =>
              g.rows.length ? (
                <section key={g.title} className="overflow-hidden rounded-xl border bg-card">
                  <h2 className="border-b bg-muted/30 px-3 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    {g.title} <span className="font-normal tabular-nums">{g.rows.length}</span>
                  </h2>
                  <ul className="divide-y">
                    {g.rows.map((s) => (
                      <SprintRowItem
                        key={s.id}
                        sprint={s}
                        selected={selected?.id === s.id}
                        editable={editable}
                        onSelect={() => setSelectedId(s.id)}
                        pending={remove.isPending && remove.variables === s.id}
                        onAction={(kind) => setDialog({ kind, sprint: s })}
                      />
                    ))}
                  </ul>
                </section>
              ) : null,
            )}
          </aside>
        </div>
      )}

      <SprintFormDialog
        projectKey={projectKey}
        sprintDays={data.project.sprint_days}
        sprint={dialog?.kind === "edit" ? dialog.sprint : null}
        open={dialog?.kind === "create" || dialog?.kind === "edit"}
        onOpenChange={(o) => !o && setDialog(null)}
      />
      {dialog?.kind === "start" ? (
        <StartSprintDialog projectKey={projectKey} sprint={dialog.sprint} sprintDays={data.project.sprint_days} open onOpenChange={(o) => !o && setDialog(null)} />
      ) : null}
      {dialog?.kind === "complete" ? <CompleteSprintDialog projectKey={projectKey} sprint={dialog.sprint} open onOpenChange={(o) => !o && setDialog(null)} /> : null}
      <AlertDialog open={dialog?.kind === "delete"} onOpenChange={(o) => !o && setDialog(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {dialog?.kind === "delete" ? dialog.sprint.name : "sprint"}?</AlertDialogTitle>
            <AlertDialogDescription>Its tickets go back to the backlog. Tickets are not deleted.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => {
                if (dialog?.kind !== "delete") return;
                const s = dialog.sprint;
                const t = startActionToast(`Deleting ${s.name}…`);
                remove.mutate(s.id, {
                  onSuccess: () => t.success(`${s.name} deleted`),
                  onError: (e) => t.fail(`Couldn't delete the sprint: ${errorText(e)}`),
                });
              }}
            >
              Delete sprint
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function StateBadge({ state }: { state: SprintWithTotals["state"] }) {
  if (state === "active") return <Badge variant="info" className="h-5 px-1.5 text-[11px]">Active</Badge>;
  if (state === "planned") return <Badge variant="outline" className="h-5 px-1.5 text-[11px]">Planned</Badge>;
  return <Badge variant="success" className="h-5 px-1.5 text-[11px]">Completed</Badge>;
}

function SprintActions({ sprint, onAction }: { sprint: SprintWithTotals; onAction: (k: "edit" | "start" | "complete" | "delete") => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon-xs" variant="ghost" aria-label={`${sprint.name} actions`} onClick={(e) => e.stopPropagation()}><MoreHorizontal /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem onSelect={() => onAction("edit")}><Pencil className="size-3.5" /> Edit</DropdownMenuItem>
        {sprint.state === "planned" ? <DropdownMenuItem onSelect={() => onAction("start")}><Play className="size-3.5" /> Start</DropdownMenuItem> : null}
        {sprint.state === "active" ? <DropdownMenuItem onSelect={() => onAction("complete")}><CheckCircle2 className="size-3.5" /> Complete</DropdownMenuItem> : null}
        {sprint.state === "planned" ? <DropdownMenuItem variant="destructive" onSelect={() => onAction("delete")}><Trash2 className="size-3.5" /> Delete</DropdownMenuItem> : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SprintRowItem({
  sprint,
  selected,
  editable,
  onSelect,
  onAction,
  pending,
}: {
  sprint: SprintWithTotals;
  selected: boolean;
  editable: boolean;
  pending?: boolean;
  onSelect: () => void;
  onAction: (k: "edit" | "start" | "complete" | "delete") => void;
}) {
  // Points when the sprint has estimates, else tickets.
  const p = sprint.points_total ? pct(sprint.points_done, sprint.points_total) : pct(sprint.done_count, sprint.count);
  // A finished sprint that left work undone shows amber, so it stands out from the clean ones.
  const left = sprint.count - sprint.done_count;
  const closedShort = sprint.state === "closed" && left > 0;
  const color =
    sprint.state === "active" ? progressColor(p, { timeUsedPct: timeUsedPct(sprint.start_at, sprint.end_at) })
    : sprint.state === "closed" ? (closedShort ? "var(--tone-yellow)" : "var(--status-done)")
    : "var(--muted-foreground)";
  const starts = sprint.state === "planned" && sprint.start_at ? dayDiff(localToday(), sprintDay(sprint.start_at)!) : null;
  const when =
    sprint.state === "active" ? sprintTimeLeft(sprint)
    : sprint.state === "closed" ? "ended"
    : starts == null ? "not scheduled" : starts > 0 ? `starts in ${starts}d` : starts === 0 ? "starts today" : "ready to start";
  return (
    <li {...pendingProps(pending)} className={pendingClass(pending)}>
      <div
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelect())}
        aria-current={selected}
        className={cn("flex cursor-pointer flex-col gap-1.5 px-3 py-2.5 outline-none transition-colors hover:bg-accent/50 focus-visible:bg-accent/60", selected && "bg-primary/[0.05] shadow-[inset_2px_0_0_var(--primary)]")}
      >
        {/* Name, then how far along it is. */}
        <div className="flex items-center gap-2">
          {sprint.state === "active" ? <CircleDot className="size-3.5 shrink-0 text-(--tone-blue)" /> : sprint.state === "closed" ? <CheckCircle2 className="size-3.5 shrink-0 text-status-done" /> : <Clock className="size-3.5 shrink-0 text-muted-foreground" />}
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{sprint.name}</span>
          {sprint.count ? (
            <span className="tint shrink-0 rounded-full border px-1.5 text-[11px] leading-[18px] font-semibold tabular-nums" style={{ "--tint": color } as CSSProperties}>{p}%</span>
          ) : null}
          {editable && sprint.state !== "closed" ? <SprintActions sprint={sprint} onAction={onAction} /> : null}
        </div>
        {/* When. */}
        <div className="truncate pl-5.5 text-xs text-muted-foreground">
          {sprintRange(sprint)}
          {when ? <span className={cn(sprint.state === "active" && "font-medium text-foreground/80")}> · {when}</span> : null}
        </div>
        <div className="ml-5.5 h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full" style={{ width: `${p}%`, backgroundColor: color }} />
        </div>
        {/* What's done, in words. */}
        <div className="flex items-center gap-2 pl-5.5 text-[11px] text-muted-foreground tabular-nums">
          <span>{sprint.count ? `${sprint.done_count} of ${sprint.count} tickets` : "No tickets yet"}</span>
          {closedShort ? <span className="font-medium text-amber-700 dark:text-amber-400">· {left} left over</span> : null}
          {sprint.points_total ? <span className="ml-auto">{sprint.points_done} of {sprint.points_total} pts</span> : null}
        </div>
      </div>
    </li>
  );
}

function SprintDetail({ sprint, editable, onAction }: { sprint: SprintWithTotals; editable: boolean; onAction: (k: "edit" | "start" | "complete" | "delete") => void }) {
  const bd = useBurndown(sprint.state === "planned" ? null : sprint.id);
  const t = bd.data?.totals;
  const cap = sprint.capacity_points;
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <header className="flex flex-wrap items-start gap-3 border-b px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-base font-semibold">{sprint.name}</h2>
            <StateBadge state={sprint.state} />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><CalendarRange className="size-3.5" />{sprintRange(sprint)}</span>
            {sprint.state === "active" ? <span className="font-medium text-foreground/80">{sprintTimeLeft(sprint)}</span> : null}
            {sprint.goal ? <span className="inline-flex min-w-0 items-center gap-1"><Target className="size-3.5 shrink-0" /><span className="truncate">{sprint.goal}</span></span> : null}
          </div>
        </div>
        {editable ? (
          <div className="flex items-center gap-2">
            {sprint.state === "planned" ? <Button size="sm" className="h-8" onClick={() => onAction("start")}><Play className="size-3.5" /> Start sprint</Button> : null}
            {sprint.state === "active" ? <Button size="sm" variant="outline" className="h-8" onClick={() => onAction("complete")}><CheckCircle2 className="size-3.5" /> Complete</Button> : null}
            {sprint.state !== "closed" ? <Button size="sm" variant="ghost" className="h-8" onClick={() => onAction("edit")}><Pencil className="size-3.5" /> Edit</Button> : null}
          </div>
        ) : null}
      </header>
      <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
        <Tile label="Scope" value={`${t?.points_total ?? sprint.points_total} pts`} hint={cap != null ? `capacity ${cap}` : undefined} warn={cap != null && (t?.points_total ?? sprint.points_total) > cap} />
        <Tile label="Done" value={`${t?.points_done ?? sprint.points_done} pts`} hint={`${pct(t?.points_done ?? sprint.points_done, t?.points_total ?? sprint.points_total)}%`} />
        <Tile label="Remaining" value={`${t?.points_remaining ?? sprint.points_total - sprint.points_done} pts`} />
        <Tile label="Tickets" value={`${t?.done_count ?? sprint.done_count}/${t?.count ?? sprint.count}`} hint="done" />
      </div>
      <div className="p-4">
        <h3 className="mb-2 text-sm font-medium">Burndown</h3>
        {sprint.state === "planned" ? (
          <p className="flex h-40 items-center justify-center rounded-lg border border-dashed text-center text-xs text-muted-foreground">The burndown starts when this sprint starts.</p>
        ) : bd.isLoading ? (
          <Skeleton className="h-64 w-full" />
        ) : bd.data ? (
          <>
            <BurndownChart days={bd.data.days} />
            <p className="mt-2 text-xs text-muted-foreground">Remaining story points per day against an ideal straight line to zero. Updated each time someone opens this page or the sprint changes.</p>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">{errorText(bd.error, "No burndown data")}</p>
        )}
      </div>
    </section>
  );
}

function Tile({ label, value, hint, warn }: { label: string; value: string; hint?: string; warn?: boolean }) {
  return (
    <div className="bg-card px-4 py-3">
      <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{label}</div>
      <div className={cn("mt-0.5 text-lg font-semibold tabular-nums", warn && "text-amber-700 dark:text-amber-400")}>{value}</div>
      {hint ? <div className="text-[11px] text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

function VelocityCard({ rows }: { rows: Velocity[] }) {
  const avg = rows.length ? Math.round(rows.reduce((n, r) => n + r.completed, 0) / rows.length) : 0;
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <header className="flex items-center gap-2 border-b px-4 py-3">
        <BarChart3 className="size-4 text-muted-foreground" />
        <h2 className="text-sm font-semibold">Velocity</h2>
        <span className="text-xs text-muted-foreground">last {rows.length || 6} completed sprints</span>
        {rows.length ? <span className="ml-auto text-xs text-muted-foreground">avg <span className="font-semibold text-foreground tabular-nums">{avg}</span> pts / sprint</span> : null}
      </header>
      <div className="p-4">
        {rows.length ? (
          <>
            <VelocityChart rows={rows} />
            <details className="mt-2 text-xs text-muted-foreground">
              <summary className="cursor-pointer select-none hover:text-foreground">Show as table</summary>
              <table className="mt-2 w-full text-left tabular-nums">
                <thead><tr className="border-b"><th className="py-1 font-medium">Sprint</th><th className="py-1 text-right font-medium">Committed</th><th className="py-1 text-right font-medium">Completed</th></tr></thead>
                <tbody>{rows.map((r) => <tr key={r.id} className="border-b last:border-0"><td className="py-1 text-foreground">{r.name}</td><td className="py-1 text-right">{r.committed}</td><td className="py-1 text-right">{r.completed}</td></tr>)}</tbody>
              </table>
            </details>
          </>
        ) : (
          <p className="flex h-32 items-center justify-center rounded-lg border border-dashed text-center text-xs text-muted-foreground">Velocity shows up after your first completed sprint.</p>
        )}
      </div>
    </section>
  );
}


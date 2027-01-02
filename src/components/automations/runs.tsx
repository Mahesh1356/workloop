"use client";

import { PendingButton } from "@/components/common/pending-button";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { useState } from "react";
import { formatDistanceToNowStrict } from "date-fns";
import { Check, CircleDashed, Clock, Loader2, RotateCcw, Square, X } from "lucide-react";
import Link from "@/components/app/link";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { nodeTitle, type FlowGraph } from "@/lib/shared/automations/graph";
import { useRun, useRunAction, useRuns, type RunRow, type RunStep } from "./hooks";
import { TypeIcon } from "./canvas-parts";

const STATUS: Record<RunRow["status"], { label: string; variant: "success" | "danger" | "warning" | "info" | "secondary" | "outline" }> = {
  done: { label: "Done", variant: "success" },
  failed: { label: "Failed", variant: "danger" },
  blocked: { label: "Loop stopped", variant: "danger" },
  waiting: { label: "Waiting", variant: "warning" },
  queued: { label: "Queued", variant: "info" },
  running: { label: "Running", variant: "info" },
  skipped: { label: "Conditions not met", variant: "secondary" },
  cancelled: { label: "Cancelled", variant: "outline" },
};

const SOURCE: Record<string, string> = { event: "", manual: "By hand", schedule: "Schedule", webhook: "Webhook", tick: "Time trigger", dry_run: "Dry run" };

/** The colour of each run status, for the small tile beside a run. */
const STATUS_LOOK: Record<RunRow["status"], { icon: typeof Check; tint: string }> = {
  done: { icon: Check, tint: "var(--tone-green)" },
  failed: { icon: X, tint: "var(--tone-red)" },
  blocked: { icon: X, tint: "var(--tone-red)" },
  waiting: { icon: Clock, tint: "var(--tone-yellow)" },
  queued: { icon: CircleDashed, tint: "var(--tone-blue)" },
  running: { icon: Loader2, tint: "var(--tone-blue)" },
  skipped: { icon: CircleDashed, tint: "var(--muted-foreground)" },
  cancelled: { icon: Square, tint: "var(--muted-foreground)" },
};

function StatusTile({ status, className }: { status: RunRow["status"]; className?: string }) {
  const look = STATUS_LOOK[status];
  const Icon = look.icon;
  return (
    <span className={cn("wl-tile flex size-7 shrink-0 items-center justify-center rounded-lg", className)} style={{ ["--tint" as string]: look.tint }} aria-hidden>
      <Icon className={cn("size-3.5", status === "running" && "animate-spin")} />
    </span>
  );
}

/** A flow's run log: runs on the left, the chosen run's steps on the right. */
export function RunsPanel({ flowId, projectKey, canManage }: { flowId: string; projectKey: string; canManage: boolean }) {
  const { data, isLoading } = useRuns(flowId);
  const [open, setOpen] = useState<string | null>(null);
  const runs = data?.runs ?? [];
  const current = open ?? runs[0]?.id ?? null;
  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <div className="flex min-h-0 flex-col border-b md:w-[400px] md:border-r md:border-b-0">
        <div className="flex items-center justify-between border-b px-4 py-2.5">
          <span className="text-sm font-semibold">Runs</span>
          {runs.length ? <span className="text-xs text-muted-foreground tabular-nums">{runs.length} shown</span> : null}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : !runs.length ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>No runs yet</EmptyTitle>
                <EmptyDescription>Runs appear here when the flow starts. Logs are kept 30 days unless an admin changes it.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul className="p-2">
              {runs.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => setOpen(r.id)}
                    aria-current={current === r.id ? "true" : undefined}
                    className={cn("flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-accent/60", current === r.id && "bg-accent")}
                  >
                    <StatusTile status={r.status} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-ui">
                        {r.item ? (
                          <>
                            <span className="font-mono text-xs text-muted-foreground">{projectKey}-{r.item.number}</span> <span className="font-medium">{r.item.title}</span>
                          </>
                        ) : (
                          <span className="text-muted-foreground">No ticket</span>
                        )}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {STATUS[r.status].label}
                        {SOURCE[r.source] ? ` · ${SOURCE[r.source]}` : ""}
                        {" · "}
                        {formatDistanceToNowStrict(new Date(r.created_at))} ago
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto bg-muted/30 p-4 md:p-6">{current ? <RunDetail runId={current} flowId={flowId} projectKey={projectKey} canManage={canManage} /> : null}</div>
    </div>
  );
}

function RunDetail({ runId, flowId, projectKey, canManage }: { runId: string; flowId: string; projectKey: string; canManage: boolean }) {
  const { data, isLoading, error } = useRun(runId);
  const act = useRunAction(flowId);
  if (error) return <p className="text-sm text-muted-foreground">Couldn&apos;t load this run: {(error as Error).message}</p>;
  if (isLoading || !data) return <Skeleton className="h-40 max-w-2xl rounded-xl" />;
  const r = data.run;
  return (
    <div className="max-w-2xl space-y-4">
      <div className="rounded-xl border bg-card p-4 shadow-xs">
        <div className="flex items-start gap-3">
          <StatusTile status={r.status} className="size-9 [&_svg]:size-4" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">{STATUS[r.status].label}</span>
              {SOURCE[r.source] ? <Badge variant="secondary" className="h-5 text-[10px]">{SOURCE[r.source]}</Badge> : null}
            </div>
            {r.item ? (
              <Link className="mt-0.5 block truncate text-ui hover:underline" href={`/p/${projectKey}/items/${r.item.number}`}>
                <span className="font-mono text-xs text-muted-foreground">{projectKey}-{r.item.number}</span> {r.item.title}
              </Link>
            ) : null}
            <span className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString()}</span>
          </div>
          {canManage && r.status === "failed" ? (
            <PendingButton size="xs" variant="outline" pending={act.isPending && act.variables?.action === "retry"} disabled={act.isPending} onClick={() => act.mutate({ runId, action: "retry" })}>
              <RotateCcw /> Retry
            </PendingButton>
          ) : null}
          {canManage && (r.status === "waiting" || r.status === "queued") ? (
            <PendingButton size="xs" variant="outline" pending={act.isPending && act.variables?.action === "cancel"} disabled={act.isPending} onClick={() => act.mutate({ runId, action: "cancel" })}>
              <Square /> Cancel
            </PendingButton>
          ) : null}
        </div>
        {r.error ? (
          <Alert variant="destructive" className="mt-3 py-2">
            <AlertDescription>{r.error}</AlertDescription>
          </Alert>
        ) : null}
        {r.status === "waiting" && r.wait_until ? (
          <p className="mt-3 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            {r.wait_kind === "approval" ? "Waiting for an answer" : r.wait_kind === "condition" ? "Waiting for the ticket to match" : "Waiting"} · looks again {formatDistanceToNowStrict(new Date(r.wait_until), { addSuffix: true })}
          </p>
        ) : null}
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold">Steps</h3>
        <StepList steps={data.steps} graph={r.graph} />
      </div>
    </div>
  );
}

const STEP_STATUS: Record<string, { label: string; cls: string }> = {
  done: { label: "Done", cls: "text-[color:var(--tone-green)]" },
  failed: { label: "Failed", cls: "text-[color:var(--tone-red)]" },
  waiting: { label: "Waiting", cls: "text-[color:var(--tone-yellow)]" },
  skipped: { label: "Skipped", cls: "text-muted-foreground" },
};

/** What each step of a run (or dry run) did, as a timeline with each step's own icon. */
export function StepList({ steps, graph }: { steps: RunStep[]; graph: FlowGraph | null }) {
  if (!steps.length) return <p className="text-xs text-muted-foreground">No steps ran.</p>;
  const node = (id: string) => graph?.nodes.find((x) => x.id === id);
  return (
    <ol className="relative">
      {steps.map((s, i) => {
        const n = node(s.node_id);
        const st = STEP_STATUS[s.status] ?? { label: "Running", cls: "text-muted-foreground" };
        return (
          <li key={s.id ?? i} className="relative flex gap-3 pb-3 last:pb-0">
            {i < steps.length - 1 ? <span aria-hidden className="absolute top-8 bottom-0 left-[13px] w-px bg-border" /> : null}
            {n ? <TypeIcon type={n.type} className="relative z-10 size-7 [&_svg]:size-3.5" /> : <span className="size-7 shrink-0 rounded-lg bg-muted" />}
            <div className="min-w-0 flex-1 rounded-lg border bg-card px-3 py-2 shadow-xs">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-ui font-medium">{n ? nodeTitle(n) : s.node_id}</span>
                <span className={cn("flex shrink-0 items-center gap-1 text-xs font-medium", st.cls)}>
                  {s.status === "done" ? <Check className="size-3.5" /> : s.status === "failed" ? <X className="size-3.5" /> : s.status === "waiting" ? <Clock className="size-3.5" /> : s.status === "skipped" ? <CircleDashed className="size-3.5" /> : <Loader2 className="size-3.5 animate-spin" />}
                  {st.label}
                </span>
              </div>
              {s.summary ? <div className="mt-0.5 text-xs break-words text-muted-foreground">{s.summary}</div> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

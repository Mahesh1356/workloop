"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { useState } from "react";
import { formatDistanceToNowStrict } from "date-fns";
import { Check, CircleDashed, Clock, Loader2, RotateCcw, Square, X } from "lucide-react";
import Link from "@/components/app/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { nodeTitle, type FlowGraph } from "@/lib/shared/automations/graph";
import { useRun, useRunAction, useRuns, type RunRow, type RunStep } from "./hooks";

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

/** A flow's run log: runs on the left, the chosen run's steps on the right. */
export function RunsPanel({ flowId, projectKey, canManage }: { flowId: string; projectKey: string; canManage: boolean }) {
  const { data, isLoading } = useRuns(flowId);
  const [open, setOpen] = useState<string | null>(null);
  const runs = data?.runs ?? [];
  const current = open ?? runs[0]?.id ?? null;
  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <div className="min-h-0 overflow-y-auto border-b md:w-[420px] md:border-r md:border-b-0">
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
          <ul className="divide-y">
            {runs.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => setOpen(r.id)} className={cn("flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-accent/50", current === r.id && "bg-accent/60")}>
                  <Badge variant={STATUS[r.status].variant}>{STATUS[r.status].label}</Badge>
                  <span className="min-w-0 flex-1 truncate text-ui">
                    {r.item ? (
                      <>
                        <span className="text-muted-foreground">{projectKey}-{r.item.number}</span> {r.item.title}
                      </>
                    ) : (
                      <span className="text-muted-foreground">No ticket</span>
                    )}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {SOURCE[r.source] ? `${SOURCE[r.source]} · ` : ""}
                    {formatDistanceToNowStrict(new Date(r.created_at))} ago
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">{current ? <RunDetail runId={current} flowId={flowId} projectKey={projectKey} canManage={canManage} /> : null}</div>
    </div>
  );
}

function RunDetail({ runId, flowId, projectKey, canManage }: { runId: string; flowId: string; projectKey: string; canManage: boolean }) {
  const { data, isLoading } = useRun(runId);
  const act = useRunAction(flowId);
  if (isLoading || !data) return <Skeleton className="h-40" />;
  const r = data.run;
  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={STATUS[r.status].variant}>{STATUS[r.status].label}</Badge>
        {r.item ? (
          <Link className="text-ui font-medium hover:underline" href={`/p/${projectKey}/items/${r.item.number}`}>
            {projectKey}-{r.item.number} {r.item.title}
          </Link>
        ) : null}
        <span className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString()}</span>
        {canManage && r.status === "failed" ? (
          <Button size="xs" variant="outline" className="ml-auto" onClick={() => act.mutate({ runId, action: "retry" })}>
            <RotateCcw /> Retry
          </Button>
        ) : null}
        {canManage && (r.status === "waiting" || r.status === "queued") ? (
          <Button size="xs" variant="outline" className="ml-auto" onClick={() => act.mutate({ runId, action: "cancel" })}>
            <Square /> Cancel
          </Button>
        ) : null}
      </div>
      {r.error ? (
        <Alert variant="destructive" className="py-2">
          <AlertDescription>{r.error}</AlertDescription>
        </Alert>
      ) : null}
      {r.status === "waiting" && r.wait_until ? (
        <p className="text-xs text-muted-foreground">
          {r.wait_kind === "approval" ? "Waiting for an answer" : r.wait_kind === "condition" ? "Waiting for the ticket to match" : "Waiting"} · looks again {formatDistanceToNowStrict(new Date(r.wait_until), { addSuffix: true })}
        </p>
      ) : null}
      <StepList steps={data.steps} graph={r.graph} />
    </div>
  );
}

/** What each step of a run (or dry run) did. */
export function StepList({ steps, graph }: { steps: RunStep[]; graph: FlowGraph | null }) {
  if (!steps.length) return <p className="text-xs text-muted-foreground">No steps ran.</p>;
  const title = (id: string) => {
    const n = graph?.nodes.find((x) => x.id === id);
    return n ? nodeTitle(n) : id;
  };
  return (
    <ol className="space-y-2">
      {steps.map((s, i) => (
        <li key={s.id ?? i} className="flex gap-2.5 rounded-md border bg-card p-2.5">
          <span className="mt-0.5">
            {s.status === "done" ? (
              <Check className="size-4 text-[color:var(--tone-green)]" />
            ) : s.status === "failed" ? (
              <X className="size-4 text-[color:var(--tone-red)]" />
            ) : s.status === "waiting" ? (
              <Clock className="size-4 text-[color:var(--tone-yellow)]" />
            ) : s.status === "skipped" ? (
              <CircleDashed className="size-4 text-muted-foreground" />
            ) : (
              <Loader2 className="size-4 animate-spin" />
            )}
          </span>
          <div className="min-w-0">
            <div className="text-ui font-medium">{title(s.node_id)}</div>
            <div className="text-xs break-words text-muted-foreground">{s.summary}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}

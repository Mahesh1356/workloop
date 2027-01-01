"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Bot, Clock, LayoutTemplate, Pause, Play, Plus, Repeat, Workflow, Zap } from "lucide-react";
import { toast } from "sonner";
import Link from "@/components/app/link";
import { ViewHeader } from "@/components/common/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { emptyGraph, triggerLabel } from "@/lib/shared/automations/graph";
import { formatDistanceToNowStrict } from "date-fns";
import { useCreateFlow, useFlows, usePauseProject, useSaveFlow, type Flow } from "./hooks";
import { TemplatesDialog } from "./templates-dialog";

/**
 * Project › Automations: the project's flows as cards (on/off, last run, trouble), the
 * templates gallery, a new blank flow, and a switch that pauses every flow at once.
 */
export function FlowList({ projectKey }: { projectKey: string }) {
  const { data, isLoading } = useFlows(projectKey);
  const create = useCreateFlow(projectKey);
  const pause = usePauseProject(projectKey);
  const router = useRouter();
  const [gallery, setGallery] = useState(false);
  const counts = useMemo(() => new Map((data?.run_counts ?? []).map((c) => [c.rule_id, c])), [data?.run_counts]);

  const newFlow = async () => {
    try {
      const r = await create.mutateAsync({ name: "New flow", graph: emptyGraph("item.created") });
      router.push(`/p/${projectKey}/automations/${r.flow.id}`);
    } catch {
      // The mutation's toast already says what went wrong.
    }
  };

  const canManage = !!data?.can_manage;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ViewHeader
        title="Automations"
        meta={data ? <span>{data.flows.length} of {data.max_flows} flows</span> : null}
        actions={
          canManage ? (
            <>
              <Button variant="outline" size="sm" onClick={() => setGallery(true)}>
                <LayoutTemplate /> Templates
              </Button>
              <Button size="sm" onClick={newFlow} disabled={create.isPending || (data?.flows.length ?? 0) >= (data?.max_flows ?? 50)}>
                <Plus /> New flow
              </Button>
            </>
          ) : null
        }
      />
      <div className="flex-1 space-y-4 px-4 pb-8 md:px-6">
        {data && !data.workspace_enabled ? (
          <Notice tone="warning" icon={AlertTriangle} text="Automations are turned off for the whole workspace. An admin can turn them on in Settings › Automations." />
        ) : null}
        {data?.paused ? <Notice tone="warning" icon={Pause} text="All flows in this project are paused. Nothing runs until they're resumed." /> : null}
        {isLoading ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-32" />
            ))}
          </div>
        ) : !data?.flows.length ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Workflow />
              </EmptyMedia>
              <EmptyTitle>No flows yet</EmptyTitle>
              <EmptyDescription>
                Flows do routine work for the team: move tickets, assign them, remind people, ask for approvals and tell other apps. Start from a template or a blank canvas.
              </EmptyDescription>
            </EmptyHeader>
            {canManage ? (
              <EmptyContent className="flex-row justify-center">
                <Button variant="outline" onClick={() => setGallery(true)}>
                  <LayoutTemplate /> Browse templates
                </Button>
                <Button onClick={newFlow}>
                  <Plus /> New flow
                </Button>
              </EmptyContent>
            ) : (
              <EmptyContent>
                <p className="text-ui text-muted-foreground">Project admins and people with &quot;Manage automations&quot; can add flows.</p>
              </EmptyContent>
            )}
          </Empty>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {data.flows.map((f) => (
              <FlowCard key={f.id} flow={f} projectKey={projectKey} canManage={canManage} counts={counts.get(f.id)} />
            ))}
          </div>
        )}
        {canManage && data?.flows.length ? (
          <div className="flex items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3">
            <div>
              <div className="text-ui font-medium">Pause every flow in this project</div>
              <div className="text-xs text-muted-foreground">For emergencies. Flows keep their settings; nothing runs until you resume.</div>
            </div>
            <Button variant="outline" size="sm" onClick={() => pause.mutate(!data.paused)} disabled={pause.isPending}>
              {data.paused ? <Play /> : <Pause />} {data.paused ? "Resume" : "Pause all"}
            </Button>
          </div>
        ) : null}
      </div>
      <TemplatesDialog open={gallery} onOpenChange={setGallery} projectKey={projectKey} onCreated={(id) => router.push(`/p/${projectKey}/automations/${id}`)} />
    </div>
  );
}

function Notice({ tone, icon: I, text }: { tone: "warning"; icon: typeof AlertTriangle; text: string }) {
  return (
    <div className="tint flex items-start gap-2 rounded-lg px-3 py-2 text-ui [--tint:var(--tone-yellow)]" data-tone={tone}>
      <I className="mt-0.5 size-4 shrink-0" /> {text}
    </div>
  );
}

const TRIGGER_ICON: Record<string, typeof Zap> = { schedule: Clock, "due.soon": Clock, "item.overdue": Clock, "item.stale": Clock, manual: Play, webhook: Repeat };

function FlowCard({ flow, projectKey, canManage, counts }: { flow: Flow; projectKey: string; canManage: boolean; counts?: { runs: number; failed: number; waiting: number } }) {
  const save = useSaveFlow(flow.id, projectKey);
  const Icon = TRIGGER_ICON[flow.trigger_kind] ?? Zap;
  const toggle = (on: boolean) =>
    save.mutate(
      { version: flow.version, enabled: on },
      { onSuccess: () => toast.success(on ? `${flow.name} is on` : `${flow.name} is off`), onError: (e) => toast.error((e as Error).message || "Couldn't change it") },
    );
  return (
    <div className="group relative flex flex-col gap-3 rounded-lg border bg-card p-4 shadow-(--card-shadow) transition-colors hover:border-foreground/20">
      <div className="flex items-start justify-between gap-3">
        <Link href={`/p/${projectKey}/automations/${flow.id}`} className="min-w-0 flex-1 after:absolute after:inset-0">
          <div className="flex items-center gap-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-md border bg-muted/50 text-muted-foreground">
              <Icon className="size-3.5" />
            </span>
            <span className="truncate text-sm font-medium">{flow.name}</span>
          </div>
        </Link>
        <Switch className="relative z-10" checked={flow.enabled} disabled={!canManage || save.isPending} onCheckedChange={toggle} aria-label={flow.enabled ? "Turn off" : "Turn on"} />
      </div>
      <div className="line-clamp-2 min-h-8 text-xs text-muted-foreground">{flow.description || triggerLabel(flow.trigger_kind)}</div>
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <Badge variant="outline">{triggerLabel(flow.trigger_kind)}</Badge>
        {flow.health === "loop" ? <Badge variant="danger">Loop found</Badge> : flow.health === "error" ? <Badge variant="danger">Last run failed</Badge> : null}
        {flow.made_by_ai ? (
          <Badge variant="info">
            <Bot /> Made by AI
          </Badge>
        ) : null}
        {flow.draft_graph ? <Badge variant="warning">Draft waiting</Badge> : null}
        {counts?.waiting ? <Badge variant="secondary">{counts.waiting} waiting</Badge> : null}
        <span className="ml-auto tabular-nums">
          {counts?.runs ? `${counts.runs} ${counts.runs === 1 ? "run" : "runs"} this week` : flow.last_run_at ? `Ran ${formatDistanceToNowStrict(new Date(flow.last_run_at))} ago` : "Hasn't run yet"}
        </span>
      </div>
    </div>
  );
}

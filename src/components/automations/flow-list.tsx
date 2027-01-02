"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Bot, Copy, LayoutTemplate, MoreHorizontal, Pause, Pencil, Play, Plus, Search, Trash2, Workflow } from "lucide-react";
import { toast } from "sonner";
import { formatDistanceToNowStrict } from "date-fns";
import { ViewHeader } from "@/components/common/page";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { UserAvatar } from "@/components/common/user-avatar";
import { usePeople } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";
import { emptyGraph, triggerLabel, type FlowGraph, type NodeType } from "@/lib/shared/automations/graph";
import { TypeIcon } from "./canvas-parts";
import { useCreateFlow, useDeleteFlow, useFlows, usePauseProject, useSaveAsTemplate, useSaveFlow, type Flow } from "./hooks";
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
  const [confirmPause, setConfirmPause] = useState(false);
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"all" | "on" | "off" | "drafts">("all");
  const counts = useMemo(() => new Map((data?.run_counts ?? []).map((c) => [c.rule_id, c])), [data?.run_counts]);
  const flows = data?.flows ?? [];
  const tally = { all: flows.length, on: flows.filter((f) => f.enabled).length, off: flows.filter((f) => !f.enabled).length, drafts: flows.filter((f) => f.draft_graph).length };
  const shown = flows.filter(
    (f) =>
      (tab === "all" || (tab === "on" && f.enabled) || (tab === "off" && !f.enabled) || (tab === "drafts" && f.draft_graph)) &&
      (!q.trim() || `${f.name} ${f.description} ${triggerLabel(f.trigger_kind)}`.toLowerCase().includes(q.trim().toLowerCase())),
  );

  // Stays true from the click until the new flow's page replaces this one, so the button keeps spinning.
  const [opening, setOpening] = useState(false);
  const newFlow = async () => {
    setOpening(true);
    try {
      const r = await create.mutateAsync({ name: "New flow", graph: emptyGraph("item.created") });
      router.push(`/p/${projectKey}/automations/${r.flow.id}`);
    } catch {
      // The mutation's toast already says what went wrong.
      setOpening(false);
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
              <Button size="sm" onClick={newFlow} aria-busy={opening || undefined} disabled={(data?.flows.length ?? 0) >= (data?.max_flows ?? 50)}>
                <Plus /> New flow
              </Button>
              {data?.flows.length ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label="More">
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {data.paused ? (
                      <DropdownMenuItem onClick={() => pause.mutate(false)}>
                        <Play /> Resume every flow
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem onClick={() => setConfirmPause(true)}>
                        <Pause /> Pause every flow…
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </>
          ) : null
        }
      />
      <div className="flex-1 space-y-4 px-4 pb-8 md:px-6">
        {data && !data.workspace_enabled ? (
          <Notice icon={AlertTriangle} text="Automations are turned off for the whole workspace. An admin can turn them on in Settings › Automations." />
        ) : null}
        {data?.paused ? (
          <Alert variant="warning" className="flex items-center gap-3 py-2">
            <Pause />
            <AlertDescription className="flex-1">Every flow in this project is paused. Nothing runs until they&apos;re resumed.</AlertDescription>
            {canManage ? (
              <Button size="sm" variant="outline" className="h-7" onClick={() => pause.mutate(false)} disabled={pause.isPending}>
                <Play /> Resume
              </Button>
            ) : null}
          </Alert>
        ) : null}
        {isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-14 rounded-lg" />
            ))}
          </div>
        ) : !flows.length ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Workflow />
              </EmptyMedia>
              <EmptyTitle>No flows yet</EmptyTitle>
              <EmptyDescription>Flows do routine work for the team: move tickets, assign them, remind people, ask for approvals and tell other apps.</EmptyDescription>
            </EmptyHeader>
            {canManage ? (
              <EmptyContent className="flex-row justify-center">
                <Button variant="outline" onClick={() => setGallery(true)}>
                  <LayoutTemplate /> Browse templates
                </Button>
                <Button onClick={newFlow} aria-busy={opening || undefined}>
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
          <>
            <div className="flex flex-wrap items-center gap-3">
              <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
                <TabsList className="h-8">
                  {(["all", "on", "off", "drafts"] as const).map((t) => (
                    <TabsTrigger key={t} value={t} className="gap-1.5 text-xs">
                      {t === "all" ? "All" : t === "on" ? "On" : t === "off" ? "Off" : "Drafts"}
                      <span className="text-muted-foreground tabular-nums">{tally[t]}</span>
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              <div className="relative ml-auto w-full max-w-64">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search flows" className="h-8 pl-8" aria-label="Search flows" />
              </div>
            </div>
            <div className="overflow-hidden rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="h-9 pl-4 text-xs">Flow</TableHead>
                    <TableHead className="hidden h-9 text-xs lg:table-cell">Steps</TableHead>
                    <TableHead className="h-9 text-xs">Status</TableHead>
                    <TableHead className="hidden h-9 text-xs md:table-cell">Last run</TableHead>
                    <TableHead className="hidden h-9 text-xs xl:table-cell">Edited</TableHead>
                    <TableHead className="h-9 w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((f) => (
                    <FlowRow key={f.id} flow={f} projectKey={projectKey} canManage={canManage} counts={counts.get(f.id)} onOpen={() => router.push(`/p/${projectKey}/automations/${f.id}`)} />
                  ))}
                  {!shown.length ? (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                        No flows match.
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </div>
      <TemplatesDialog open={gallery} onOpenChange={setGallery} projectKey={projectKey} onCreated={(id) => router.push(`/p/${projectKey}/automations/${id}`)} />
      <AlertDialog open={confirmPause} onOpenChange={setConfirmPause}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Pause every flow in this project?</AlertDialogTitle>
            <AlertDialogDescription>Flows keep their settings, and nothing runs until you resume them. Use this if something is going wrong.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => pause.mutate(true)}>Pause every flow</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Notice({ icon: I, text }: { icon: typeof AlertTriangle; text: string }) {
  return (
    <Alert variant="warning" className="py-2">
      <I />
      <AlertDescription>{text}</AlertDescription>
    </Alert>
  );
}

/** The steps a flow runs, in the order it reaches them, as a row of small icons. */
function stepChain(g: FlowGraph): NodeType[] {
  const start = g.nodes.find((n) => n.type === "trigger");
  if (!start) return [];
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const seen = new Set([start.id]);
  const order: NodeType[] = [];
  const queue = [start.id];
  while (queue.length) {
    const id = queue.shift()!;
    const n = byId.get(id);
    if (!n) continue;
    order.push(n.type);
    for (const e of g.edges) if (e.source === id && !seen.has(e.target)) { seen.add(e.target); queue.push(e.target); }
  }
  return order;
}

function FlowRow({ flow, projectKey, canManage, counts, onOpen }: { flow: Flow; projectKey: string; canManage: boolean; counts?: { runs: number; failed: number; waiting: number }; onOpen: () => void }) {
  const save = useSaveFlow(flow.id, projectKey);
  const router = useRouter();
  const create = useCreateFlow(projectKey);
  const remove = useDeleteFlow(projectKey);
  const asTemplate = useSaveAsTemplate(flow.id);
  const { data: people } = usePeople();
  const editor = people?.find((p) => p.user_id === (flow.updated_by ?? flow.created_by));
  const chain = stepChain(flow.graph);
  const toggle = (on: boolean) =>
    save.mutate(
      { version: flow.version, enabled: on },
      { onSuccess: () => toast.success(on ? `${flow.name} is on` : `${flow.name} is off`), onError: (e) => toast.error((e as Error).message || "Couldn't change it") },
    );
  const failed = flow.health === "error" || flow.health === "loop";
  return (
    <TableRow className="group cursor-pointer" onClick={onOpen}>
      <TableCell className="py-3 pl-4">
        <div className="flex items-center gap-3">
          <TypeIcon type="trigger" className="size-8" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-medium">{flow.name}</span>
              {flow.made_by_ai ? <Badge variant="info" className="h-4 px-1.5 text-[10px]"><Bot /> AI</Badge> : null}
              {flow.draft_graph ? <Badge variant="warning" className="h-4 px-1.5 text-[10px]">Draft</Badge> : null}
            </div>
            <div className="truncate text-xs text-muted-foreground">When {triggerLabel(flow.trigger_kind).toLowerCase()}</div>
          </div>
        </div>
      </TableCell>
      <TableCell className="hidden lg:table-cell">
        <div className="flex items-center">
          {chain.slice(0, 6).map((t, i) => (
            <span key={i} className="flex items-center">
              {i > 0 ? <span aria-hidden className="h-px w-2 bg-border" /> : null}
              <TypeIcon type={t} className="size-6 [&_svg]:size-3.5" />
            </span>
          ))}
          {chain.length > 6 ? <span className="ml-1.5 text-xs text-muted-foreground">+{chain.length - 6}</span> : null}
        </div>
      </TableCell>
      <TableCell onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <Switch checked={flow.enabled} pending={save.isPending} disabled={!canManage || save.isPending} onCheckedChange={toggle} aria-label={flow.enabled ? `Turn ${flow.name} off` : `Turn ${flow.name} on`} />
          <span className="flex items-center gap-1.5 text-xs">
            <span className={cn("size-1.5 rounded-full", flow.enabled ? "bg-[color:var(--tone-green)]" : "bg-muted-foreground/50")} />
            {flow.enabled ? "On" : "Off"}
          </span>
        </div>
      </TableCell>
      <TableCell className="hidden md:table-cell">
        {flow.last_run_at ? (
          <div className="text-xs">
            <div className="flex items-center gap-1.5">
              <span className={cn("size-1.5 rounded-full", failed ? "bg-destructive" : "bg-[color:var(--tone-green)]")} />
              {formatDistanceToNowStrict(new Date(flow.last_run_at))} ago
            </div>
            <div className="text-muted-foreground">
              {counts?.runs ?? 0} {counts?.runs === 1 ? "run" : "runs"} in 7 days{counts?.failed ? `, ${counts.failed} failed` : ""}
            </div>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Hasn&apos;t run yet</span>
        )}
      </TableCell>
      <TableCell className="hidden xl:table-cell">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {editor ? <UserAvatar user={editor} size="xs" /> : null}
          <span className="truncate">{editor ? `${editor.display_name.split(" ")[0]}, ` : ""}{formatDistanceToNowStrict(new Date(flow.updated_at))} ago</span>
        </div>
      </TableCell>
      <TableCell onClick={(e) => e.stopPropagation()} className="pr-3">
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-xs" className="opacity-60 group-hover:opacity-100" aria-label={`More for ${flow.name}`}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>More</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={onOpen}>
              <Pencil /> Edit
            </DropdownMenuItem>
            {canManage ? (
              <>
                <DropdownMenuItem onClick={() => create.mutate({ name: `${flow.name} (copy)`.slice(0, 120), description: flow.description, graph: flow.graph }, { onSuccess: (r) => { toast.success("Copied. The copy starts switched off."); router.push(`/p/${projectKey}/automations/${r.flow.id}`); } })}>
                  <Copy /> Duplicate
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => asTemplate.mutate({}, { onSuccess: () => toast.success("Saved as a template") })}>
                  <LayoutTemplate /> Save as a template
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => { if (confirm(`Delete "${flow.name}" and its run log?`)) remove.mutate(flow.id); }}>
                  <Trash2 /> Delete
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </TableCell>
    </TableRow>
  );
}

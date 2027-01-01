"use client";

import "@xyflow/react/dist/style.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  NodeChangeset,
  EdgeChangeset,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  CircleStop,
  Clock,
  Copy,
  FlaskConical,
  GitBranch,
  Hand,
  Loader2,
  MoreHorizontal,
  Play,
  Save,
  Split,
  Trash2,
  Webhook,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import Link from "@/components/app/link";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiClientError } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { useProject } from "@/components/projects/hooks";
import { useProjectMeta } from "@/components/items/hooks/queries";
import { useChannels } from "@/components/integrations/channel-hooks";
import { useProjectForms } from "@/components/forms/hooks";
import { HANDLES, checkGraph, newNodeId, nodeTitle, triggerOf, type FlowGraph, type FlowNode, type GraphProblem, type NodeType } from "@/lib/shared/automations/graph";
import { nodeSummary, type Lookup } from "./describe";
import { useDeleteFlow, useDraftAction, useDryRun, useFlow, useNewHookAddress, useSaveAsTemplate, useSaveFlow, type RunStep } from "./hooks";
import { NodeSettings, defaultAction, type Options } from "./node-settings";
import { RunsPanel, StepList } from "./runs";

/**
 * The flow canvas (React Flow): palette on the left, the flow in the middle, the selected
 * step's settings on the right. Changes stay local until Save; the page checks for
 * changes made elsewhere (another person, or someone's AI) every few seconds.
 */

const TYPE_META: Record<NodeType, { icon: LucideIcon; label: string; tint: string }> = {
  trigger: { icon: Zap, label: "Trigger", tint: "var(--tone-blue)" },
  condition: { icon: GitBranch, label: "Condition", tint: "var(--tone-yellow)" },
  branch: { icon: Split, label: "If / else", tint: "var(--tone-yellow)" },
  action: { icon: Play, label: "Action", tint: "var(--tone-green)" },
  approval: { icon: Hand, label: "Ask for approval", tint: "var(--tone-purple, var(--tone-blue))" },
  wait: { icon: Clock, label: "Wait", tint: "var(--tone-gray, var(--muted-foreground))" },
  end: { icon: CircleStop, label: "End", tint: "var(--tone-gray, var(--muted-foreground))" },
};

const HANDLE_LABEL: Record<string, string> = { yes: "Yes", no: "No", approved: "Approved", rejected: "Rejected", timeout: "Timeout" };

type StepData = { node: FlowNode; summary: string; problems: string[]; status?: RunStep["status"] };
type StepNode = Node<StepData, "step">;

function StepCard({ data, selected }: NodeProps<StepNode>) {
  const n = data.node;
  const meta = TYPE_META[n.type];
  const outs = HANDLES[n.type];
  const tone = data.status === "failed" ? "var(--tone-red)" : data.status === "done" ? "var(--tone-green)" : data.status === "waiting" ? "var(--tone-yellow)" : undefined;
  return (
    <div
      className={cn(
        "w-[260px] rounded-lg border bg-card text-left shadow-(--card-shadow) transition-shadow",
        selected && "ring-2 ring-primary/60",
        data.problems.length && "border-[color:var(--tone-red)]",
        tone && "ring-2",
      )}
      style={tone ? ({ "--tw-ring-color": tone } as React.CSSProperties) : undefined}
    >
      {n.type !== "trigger" ? <Handle type="target" position={Position.Top} className="!size-2.5 !border-2 !border-background !bg-muted-foreground" /> : null}
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <span className="tint-square flex size-6 shrink-0 items-center justify-center rounded-md" style={{ "--tint": meta.tint } as React.CSSProperties}>
          <meta.icon className="size-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{meta.label}</div>
          <div className="truncate text-ui font-medium">{nodeTitle(n)}</div>
        </div>
        {data.problems.length ? <AlertTriangle className="size-4 text-[color:var(--tone-red)]" aria-label="Has problems" /> : null}
        {data.status === "done" ? <Check className="size-4 text-[color:var(--tone-green)]" /> : null}
      </div>
      <div className="line-clamp-3 px-3 py-2 text-xs text-muted-foreground">{data.summary}</div>
      {outs.length ? (
        <div className="relative flex h-5 justify-around border-t text-[10px] text-muted-foreground">
          {outs.map((h) => (
            <div key={h ?? "next"} className="relative flex flex-1 items-center justify-center">
              {h ? HANDLE_LABEL[h] : ""}
              <Handle id={h ?? undefined} type="source" position={Position.Bottom} className="!size-2.5 !border-2 !border-background !bg-primary" />
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const nodeTypes = { step: StepCard };

export function FlowEditor({ flowId, projectKey }: { flowId: string; projectKey: string }) {
  return (
    <ReactFlowProvider>
      <EditorInner flowId={flowId} projectKey={projectKey} />
    </ReactFlowProvider>
  );
}

function EditorInner({ flowId, projectKey }: { flowId: string; projectKey: string }) {
  const router = useRouter();
  const { data, isLoading, error } = useFlow(flowId);
  const { data: project } = useProject(projectKey);
  const { data: meta } = useProjectMeta(projectKey);
  const canManage = !!data?.can_manage;
  const channels = useChannels({ project: projectKey });
  const forms = useProjectForms(projectKey);
  const save = useSaveFlow(flowId, projectKey);
  const draft = useDraftAction(flowId);
  const remove = useDeleteFlow(projectKey);
  const dry = useDryRun(flowId);
  const hook = useNewHookAddress(flowId);
  const asTemplate = useSaveAsTemplate(flowId);

  const [graph, setGraph] = useState<FlowGraph | null>(null);
  const [name, setName] = useState("");
  const [dirty, setDirty] = useState(false);
  const [baseVersion, setBaseVersion] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const [tab, setTab] = useState<"flow" | "runs">("flow");
  const [showDraft, setShowDraft] = useState(false);
  const [dryResult, setDryResult] = useState<{ ticket: string | null; steps: RunStep[]; status: string; error: string | null } | null>(null);
  const [dryTicket, setDryTicket] = useState("");
  const [newHook, setNewHook] = useState<string | null>(null);
  const [serverProblems, setServerProblems] = useState<GraphProblem[]>([]);

  useCrumbs([{ label: projectKey, href: `/p/${projectKey}` }, { label: "Automations", href: `/p/${projectKey}/automations` }, { label: data?.flow.name ?? "Flow" }]);

  // Load, and follow changes made elsewhere while there are no unsaved edits here.
  const flow = data?.flow;
  // (Adjusting state while rendering, as React recommends, instead of an effect.)
  if (flow && (baseVersion === null || (!dirty && flow.version !== baseVersion))) {
    setGraph(flow.graph);
    setName(flow.name);
    setBaseVersion(flow.version);
  }
  const changedElsewhere = !!flow && dirty && baseVersion !== null && flow.version !== baseVersion;

  const lookup: Lookup = useMemo(() => {
    const m = (xs: { id: string; name: string }[] | undefined) => new Map((xs ?? []).map((x) => [x.id, x.name]));
    const st = m(meta?.statuses);
    const lb = m(meta?.labels);
    const ty = m(meta?.types);
    const sp = m(meta?.sprints);
    const fd = m(meta?.custom_fields);
    const ch = m(channels.data?.channels);
    const people = new Map((project?.members ?? []).filter((x) => x.user).map((x) => [x.user!.user_id, x.user!.display_name]));
    if (project?.lead) people.set(project.lead.user_id, project.lead.display_name);
    return { status: (id) => st.get(id), label: (id) => lb.get(id), type: (id) => ty.get(id), sprint: (id) => sp.get(id), field: (id) => fd.get(id), channel: (id) => ch.get(id), person: (id) => people.get(id) };
  }, [meta, project, channels.data]);

  const options: Options = useMemo(
    () => ({
      statuses: (meta?.statuses ?? []).map((s) => ({ id: s.id, name: s.name, category: s.category })),
      types: (meta?.types ?? []).map((t) => ({ id: t.id, name: t.name })),
      labels: (meta?.labels ?? []).map((l) => ({ id: l.id, name: l.name })),
      sprints: (meta?.sprints ?? []).map((s) => ({ id: s.id, name: s.name, state: s.state })),
      fields: (meta?.custom_fields ?? []).map((f) => ({ id: f.id, name: f.name, kind: f.kind })),
      channels: (channels.data?.channels ?? []).map((c) => ({ id: c.id, name: c.name })),
      forms: (forms.data ?? []).map((f) => ({ id: f.id, title: f.title })),
      people: [
        ...new Map(
          [...(project?.lead ? [[project.lead.user_id, project.lead.display_name] as const] : []), ...(project?.members ?? []).filter((x) => x.user).map((x) => [x.user!.user_id, x.user!.display_name] as const)].map(([id, n]) => [id, n]),
        ).entries(),
      ].map(([id, name]) => ({ id, name })),
    }),
    [meta, project, channels.data, forms.data],
  );

  const shown = showDraft && flow?.draft_graph ? flow.draft_graph : graph;
  const problems = useMemo(() => (shown ? checkGraph(shown) : []), [shown]);
  const readOnly = !canManage || (showDraft && !!flow?.draft_graph);
  const stepStatus = useMemo(() => new Map((dryResult?.steps ?? []).map((s) => [s.node_id, s.status])), [dryResult]);

  const [rfNodes, setRfNodes, onRfNodesChange] = useNodesState<StepNode>([]);
  useEffect(() => {
    if (!shown) return;
    setRfNodes((prev) => {
      const old = new Map(prev.map((p) => [p.id, p]));
      return shown.nodes.map((n) => ({
        ...(old.get(n.id) ?? {}),
        id: n.id,
        type: "step" as const,
        position: n.position,
        selected: n.id === selected,
        deletable: !readOnly && n.type !== "trigger",
        draggable: !readOnly,
        data: { node: n, summary: nodeSummary(n, lookup), problems: problems.filter((p) => p.nodeId === n.id).map((p) => p.message), status: stepStatus.get(n.id) },
      }));
    });
  }, [shown, lookup, problems, selected, readOnly, stepStatus, setRfNodes]);

  const rfEdges: Edge[] = useMemo(
    () =>
      (shown?.edges ?? []).map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle ?? null,
        selected: e.id === selectedEdge,
        deletable: !readOnly,
        label: e.sourceHandle ? HANDLE_LABEL[e.sourceHandle] : undefined,
        animated: stepStatus.has(e.source) && stepStatus.has(e.target),
        type: "smoothstep",
      })),
    [shown, selectedEdge, readOnly, stepStatus],
  );

  const edit = useCallback((fn: (g: FlowGraph) => FlowGraph) => {
    setGraph((g) => (g ? fn(g) : g));
    setDirty(true);
    setServerProblems([]);
  }, []);

  const onNodesChange = useCallback(
    (set: NodeChangeset<StepNode>) => {
      const changes = set.toArray();
      onRfNodesChange(new NodeChangeset<StepNode>(changes.filter((c) => c.type !== "remove" && c.type !== "select")));
      for (const c of changes) {
        if (c.type === "select") setSelected(c.selected ? c.id : (s) => (s === c.id ? null : s));
        if (readOnly) continue;
        if (c.type === "position" && c.position && !c.dragging) edit((g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === c.id ? ({ ...n, position: c.position! } as FlowNode) : n)) }));
        if (c.type === "remove") edit((g) => ({ nodes: g.nodes.filter((n) => n.id !== c.id || n.type === "trigger"), edges: g.edges.filter((e) => e.source !== c.id && e.target !== c.id) }));
      }
    },
    [onRfNodesChange, edit, readOnly],
  );
  const onEdgesChange = useCallback(
    (set: EdgeChangeset<Edge>) => {
      for (const c of set.toArray()) {
        if (c.type === "select") setSelectedEdge(c.selected ? c.id : null);
        if (c.type === "remove" && !readOnly) edit((g) => ({ ...g, edges: g.edges.filter((e) => e.id !== c.id) }));
      }
    },
    [edit, readOnly],
  );
  const onConnect = useCallback(
    (c: Connection) => {
      if (readOnly || !c.source || !c.target || c.source === c.target) return;
      const handle = (c.sourceHandle ?? null) as FlowGraph["edges"][number]["sourceHandle"];
      edit((g) => ({
        ...g,
        edges: [...g.edges.filter((e) => !(e.source === c.source && (e.sourceHandle ?? null) === handle)), { id: `e_${c.source}_${handle ?? "n"}_${c.target}`.slice(0, 40), source: c.source!, target: c.target!, sourceHandle: handle }],
      }));
    },
    [edit, readOnly],
  );

  /** Add a step under the selected one (or the last one) and connect it to a free output. */
  const addStep = (type: Exclude<NodeType, "trigger">) => {
    if (!graph || readOnly) return;
    const id = newNodeId(graph, type);
    const from = graph.nodes.find((n) => n.id === selected) ?? graph.nodes[graph.nodes.length - 1];
    const used = new Set<string | null>(graph.edges.filter((e) => e.source === from.id).map((e) => e.sourceHandle ?? null));
    const free = HANDLES[from.type].find((h) => !used.has(h)) as FlowGraph["edges"][number]["sourceHandle"] | undefined;
    const position = { x: from.position.x + (free && free !== HANDLES[from.type][0] ? 300 : 0), y: from.position.y + 180 };
    const base = { id, position };
    const node: FlowNode =
      type === "condition" || type === "branch"
        ? { ...base, type, conditions: { match: "all", rules: [] } }
        : type === "action"
          ? { ...base, type, action: defaultAction("comment", options) }
          : type === "approval"
            ? { ...base, type, approval: { approver: { kind: "lead" }, question: "Approve {{ticket.key}}?", timeoutHours: 72 } }
            : type === "wait"
              ? { ...base, type, wait: { mode: "duration", amount: 1, unit: "days" } }
              : { ...base, type: "end" };
    edit((g) => ({ nodes: [...g.nodes, node], edges: free !== undefined ? [...g.edges, { id: `e_${from.id}_${free ?? "n"}_${id}`.slice(0, 40), source: from.id, target: id, sourceHandle: free }] : g.edges }));
    setSelected(id);
  };

  const doSave = async (extra: { enabled?: boolean } = {}) => {
    if (!flow || !graph || baseVersion === null) return;
    try {
      const r = await save.mutateAsync({ version: changedElsewhere ? flow.version : baseVersion, ...(dirty ? { name, graph } : name !== flow.name ? { name } : {}), ...extra });
      setBaseVersion(r.flow.version);
      setGraph(r.flow.graph);
      setDirty(false);
      if (r.webhook_token) setNewHook(r.webhook_token);
      toast.success(extra.enabled !== undefined ? (extra.enabled ? "Flow turned on" : "Flow turned off") : "Flow saved");
    } catch (e) {
      const details = e instanceof ApiClientError ? (e.details as { problems?: GraphProblem[] } | undefined) : undefined;
      if (details?.problems) setServerProblems(details.problems);
      toast.error(e instanceof Error ? e.message : "Couldn't save the flow");
    }
  };

  const runDry = async () => {
    if (!graph) return;
    setTab("flow");
    try {
      const r = await dry.mutateAsync({ item: dryTicket.trim() || undefined, graph: dirty ? graph : undefined });
      setDryResult({ ticket: r.ticket?.key ?? null, steps: r.steps, status: r.status, error: r.error });
      setSelected(null);
    } catch (e) {
      const details = e instanceof ApiClientError ? (e.details as { problems?: GraphProblem[] } | undefined) : undefined;
      if (details?.problems) setServerProblems(details.problems);
      toast.error(e instanceof Error ? e.message : "The dry run didn't work");
    }
  };

  if (error) return <div className="p-6 text-ui text-muted-foreground">This flow doesn&apos;t exist or you can&apos;t see it.</div>;
  if (isLoading || !flow || !shown) {
    return (
      <div className="space-y-3 p-6">
        <Skeleton className="h-9 w-80" />
        <Skeleton className="h-[60vh] w-full" />
      </div>
    );
  }

  const selNode = shown.nodes.find((n) => n.id === selected) ?? null;
  const trig = triggerOf(shown);
  const hookUrl = newHook ? `${typeof window !== "undefined" ? window.location.origin : ""}/api/v1/automations/hooks/${newHook}` : null;
  const allProblems = [...problems, ...serverProblems.filter((p) => !problems.some((q) => q.message === p.message))];

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      {/* Top bar */}
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2 md:px-4">
        <Button variant="ghost" size="icon-sm" asChild>
          <Link href={`/p/${projectKey}/automations`} aria-label="Back to automations">
            <ArrowLeft />
          </Link>
        </Button>
        <Input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setDirty(true);
          }}
          disabled={!canManage}
          className="h-8 w-56 border-transparent bg-transparent px-1.5 text-sm font-semibold shadow-none hover:border-input focus-visible:border-input md:w-80"
          aria-label="Flow name"
        />
        <div className="flex flex-wrap items-center gap-1.5">
          {flow.enabled ? <Badge variant="success">On</Badge> : <Badge variant="outline">Off</Badge>}
          {flow.made_by_ai ? (
            <Badge variant="info">
              <Bot /> Made by AI{flow.enabled ? "" : ", not on yet"}
            </Badge>
          ) : null}
          {flow.health === "loop" ? <Badge variant="danger">Loop found</Badge> : flow.health === "error" ? <Badge variant="danger">Last run failed</Badge> : null}
          {dirty ? <Badge variant="warning">Unsaved</Badge> : null}
        </div>
        <Tabs value={tab} onValueChange={(v) => setTab(v as "flow" | "runs")} className="ml-auto">
          <TabsList className="h-8">
            <TabsTrigger value="flow" className="text-xs">Flow</TabsTrigger>
            <TabsTrigger value="runs" className="text-xs">Runs</TabsTrigger>
          </TabsList>
        </Tabs>
        {canManage ? (
          <>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm">
                  <FlaskConical /> Dry run
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 space-y-2">
                <p className="text-ui font-medium">Test on a real ticket</p>
                <p className="text-xs text-muted-foreground">Nothing changes. Each step says what it would do. Empty uses the most recently changed ticket.</p>
                <Input value={dryTicket} onChange={(e) => setDryTicket(e.target.value)} placeholder={`${projectKey}-1`} className="h-8" />
                <Button size="sm" className="w-full" onClick={runDry} disabled={dry.isPending}>
                  {dry.isPending ? <Loader2 className="animate-spin" /> : <FlaskConical />} Run the test
                </Button>
              </PopoverContent>
            </Popover>
            <Button size="sm" onClick={() => doSave()} disabled={save.isPending || (!dirty && name === flow.name)}>
              {save.isPending ? <Loader2 className="animate-spin" /> : <Save />} Save
            </Button>
            <label className="flex items-center gap-2 pl-1 text-xs text-muted-foreground">
              <Switch checked={flow.enabled} disabled={save.isPending || dirty} onCheckedChange={(v) => doSave({ enabled: v })} aria-label="Flow on or off" />
              {dirty ? "Save first" : flow.enabled ? "On" : "Off"}
            </label>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="More">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => asTemplate.mutate({})}>
                  <Copy /> Save as a template
                </DropdownMenuItem>
                {trig?.kind === "webhook" ? (
                  <DropdownMenuItem onClick={() => hook.mutate(undefined, { onSuccess: (r) => setNewHook(r.token) })}>
                    <Webhook /> New webhook address
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive"
                  onClick={async () => {
                    if (!confirm(`Delete "${flow.name}" and its run log?`)) return;
                    await remove.mutateAsync(flow.id);
                    router.push(`/p/${projectKey}/automations`);
                  }}
                >
                  <Trash2 /> Delete flow
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        ) : null}
      </div>

      {/* Notices */}
      {changedElsewhere ? (
        <Banner tone="var(--tone-yellow)">
          This flow was changed somewhere else while you were editing.
          <Button size="xs" variant="outline" onClick={() => { setDirty(false); setBaseVersion(null); }}>Reload</Button>
          <Button size="xs" variant="ghost" onClick={() => doSave()}>Keep mine</Button>
        </Banner>
      ) : null}
      {flow.draft_graph ? (
        <Banner tone="var(--tone-blue)">
          <Bot className="size-4" /> A change made through the AI connection is waiting. The flow keeps running as it was until someone uses it.
          <Button size="xs" variant="outline" onClick={() => setShowDraft((v) => !v)}>{showDraft ? "Show current" : "Preview"}</Button>
          {canManage ? (
            <>
              <Button size="xs" onClick={() => draft.mutate({ action: "use", version: flow.version }, { onSuccess: () => { setShowDraft(false); setBaseVersion(null); } })}>Use this version</Button>
              <Button size="xs" variant="ghost" onClick={() => draft.mutate({ action: "discard", version: flow.version }, { onSuccess: () => setShowDraft(false) })}>Discard</Button>
            </>
          ) : null}
        </Banner>
      ) : null}
      {hookUrl ? (
        <Banner tone="var(--tone-green)">
          <Webhook className="size-4" /> This flow&apos;s address (shown once):
          <code className="max-w-[50vw] truncate rounded bg-background px-1.5 py-0.5 text-xs">{hookUrl}</code>
          <Button size="xs" variant="outline" onClick={() => navigator.clipboard.writeText(hookUrl).then(() => toast.success("Address copied"))}>Copy</Button>
          <Button size="icon-xs" variant="ghost" onClick={() => setNewHook(null)} aria-label="Hide"><X /></Button>
        </Banner>
      ) : null}

      {tab === "runs" ? (
        <RunsPanel flowId={flowId} projectKey={projectKey} canManage={canManage} />
      ) : (
        <>
          {/* Phones: a read-only list of the steps. */}
          <div className="space-y-2 p-4 md:hidden">
            <p className="text-xs text-muted-foreground">Edit flows on a wider screen. Here you can turn them on or off and see their steps.</p>
            {shown.nodes.map((n) => (
              <div key={n.id} className="rounded-lg border bg-card p-3">
                <div className="text-[11px] font-medium text-muted-foreground uppercase">{TYPE_META[n.type].label}</div>
                <div className="text-ui font-medium">{nodeTitle(n)}</div>
                <div className="text-xs text-muted-foreground">{nodeSummary(n, lookup)}</div>
              </div>
            ))}
          </div>
          <div className="hidden h-[calc(100dvh-13rem)] min-h-[480px] md:flex">
            {/* Palette */}
            {!readOnly ? (
              <div className="flex w-44 shrink-0 flex-col gap-1 border-r bg-column/40 p-2">
                <div className="px-1 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Add a step</div>
                {(["condition", "branch", "action", "approval", "wait", "end"] as const).map((t) => {
                  const M = TYPE_META[t];
                  return (
                    <button key={t} type="button" onClick={() => addStep(t)} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-ui hover:bg-accent">
                      <span className="tint-square flex size-6 items-center justify-center rounded-md" style={{ "--tint": M.tint } as React.CSSProperties}>
                        <M.icon className="size-3.5" />
                      </span>
                      {M.label}
                    </button>
                  );
                })}
                <p className="mt-auto px-1 text-[11px] leading-snug text-muted-foreground">Select a step first: the new one joins under it. Drag from a dot to connect. Select and press Delete to remove.</p>
              </div>
            ) : null}
            {/* Canvas */}
            <div className="wl-flow relative min-w-0 flex-1">
              <ReactFlow
                nodes={rfNodes}
                edges={rfEdges}
                nodeTypes={nodeTypes}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onPaneClick={() => {
                  setSelected(null);
                  setSelectedEdge(null);
                }}
                fitView
                fitViewOptions={{ padding: "40px", maxZoom: 1 }}
                deleteKeyCode={readOnly ? null : ["Backspace", "Delete"]}
                nodesConnectable={!readOnly}
                proOptions={{ hideAttribution: true }}
                minZoom={0.3}
              >
                <Background gap={20} size={1} />
                <Controls showInteractive={false} />
                <FitOnce count={rfNodes.length} />
              </ReactFlow>
              {allProblems.length ? (
                <div className="absolute bottom-3 left-1/2 z-10 max-w-[70%] -translate-x-1/2 rounded-lg border bg-card px-3 py-2 text-xs shadow-lg">
                  <div className="mb-1 flex items-center gap-1.5 font-medium text-[color:var(--tone-red)]">
                    <AlertTriangle className="size-3.5" /> {allProblems.length} {allProblems.length === 1 ? "thing" : "things"} to fix before this can be saved
                  </div>
                  <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
                    {allProblems.slice(0, 4).map((p, i) => (
                      <li key={i}>{p.message}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
            {/* Side panel */}
            <div className="w-80 shrink-0 overflow-y-auto border-l bg-background p-4">
              {dryResult && !selNode ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold">Dry run{dryResult.ticket ? ` on ${dryResult.ticket}` : ""}</h2>
                    <Button variant="ghost" size="icon-xs" onClick={() => setDryResult(null)} aria-label="Close">
                      <X />
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">Nothing was changed. This is what the flow would do now.</p>
                  <StepList steps={dryResult.steps} graph={shown} />
                  {dryResult.error ? <p className="text-xs text-[color:var(--tone-red)]">{dryResult.error}</p> : null}
                </div>
              ) : selNode ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold">{TYPE_META[selNode.type].label}</h2>
                    {!readOnly && selNode.type !== "trigger" ? (
                      <Button variant="ghost" size="icon-xs" onClick={() => onNodesChange(new NodeChangeset<StepNode>([{ type: "remove", id: selNode.id }]))} aria-label="Delete step">
                        <Trash2 />
                      </Button>
                    ) : null}
                  </div>
                  <NodeSettings node={selNode} o={options} triggerKind={trig?.kind} disabled={readOnly} onChange={(n) => edit((g) => ({ ...g, nodes: g.nodes.map((x) => (x.id === n.id ? n : x)) }))} />
                </div>
              ) : (
                <div className="space-y-3 text-ui">
                  <h2 className="text-sm font-semibold">{flow.name}</h2>
                  <p className="text-xs text-muted-foreground">Select a step to change it. Changes to this flow show in ticket history as &quot;Workloop · {flow.name}&quot;.</p>
                  <ul className="space-y-1 text-xs text-muted-foreground">
                    <li>New flows start switched off. Try a dry run, then turn it on.</li>
                    <li>A flow that would run again on the same ticket in one chain is stopped, and admins are told.</li>
                  </ul>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** Fit the flow into view once its steps have been measured. */
function FitOnce({ count }: { count: number }) {
  const ready = useNodesInitialized();
  const { fitView } = useReactFlow();
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!ready || done || !count) return;
    // Fit once the steps are measured, and again after the page has settled (banners and
    // the side panel can change the canvas size in the first moments).
    const fit = () => void fitView({ padding: "40px", maxZoom: 1, duration: 0 });
    const t1 = setTimeout(fit, 250);
    const t2 = setTimeout(() => {
      fit();
      setDone(true);
    }, 900);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [ready, done, fitView, count]);
  return null;
}

function Banner({ tone, children }: { tone: string; children: React.ReactNode }) {
  return (
    <div className="tint flex flex-wrap items-center gap-2 border-b px-4 py-2 text-ui" style={{ "--tint": tone } as React.CSSProperties}>
      {children}
    </div>
  );
}

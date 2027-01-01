"use client";

import "@xyflow/react/dist/style.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Background,
  BackgroundVariant,
  ControlButton,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  NodeChangeset,
  EdgeChangeset,
  type Connection,
} from "@xyflow/react";
import { useTheme } from "next-themes";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Copy,
  FlaskConical,
  Loader2,
  MoreHorizontal,
  Save,
  Sparkles,
  Trash2,
  Webhook,
  X,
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
import { useProject } from "@/components/projects/hooks";
import { useProjectMeta } from "@/components/items/hooks/queries";
import { useChannels } from "@/components/integrations/channel-hooks";
import { useProjectForms } from "@/components/forms/hooks";
import { HANDLES, autoLayout, checkGraph, newNodeId, nodeTitle, triggerOf, type FlowGraph, type FlowNode, type GraphProblem, type NodeType } from "@/lib/shared/automations/graph";
import { nodeSummary, type Lookup } from "./describe";
import { useDeleteFlow, useDraftAction, useDryRun, useFlow, useNewHookAddress, useSaveAsTemplate, useSaveFlow, type RunStep } from "./hooks";
import { NodeSettings, defaultAction, type Options } from "./node-settings";
import { ADDABLE, AddEdge, CanvasContext, PALETTE_NAME, StepCard, TYPE_META, TypeIcon, type AddEdgeType, type CanvasActions, type StepNode } from "./canvas-parts";
import { RunsPanel, StepList } from "./runs";

/**
 * The flow canvas (React Flow): palette on the left, the flow in the middle, the selected
 * step's settings on the right. Changes stay local until Save; the page checks for
 * changes made elsewhere (another person, or someone's AI) every few seconds.
 */

const nodeTypes = { step: StepCard };
const edgeTypes = { add: AddEdge };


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
  // A new flow with just its trigger isn't a problem yet: the empty state says what to do.
  const problems = useMemo(() => (shown ? checkGraph(shown).filter((p) => !(shown.nodes.length === 1 && p.message === "Connect the trigger to a next step")) : []), [shown]);
  const readOnly = !canManage || (showDraft && !!flow?.draft_graph);
  const stepStatus = useMemo(() => new Map((dryResult?.steps ?? []).map((s) => [s.node_id, s.status])), [dryResult]);

  // Steps numbered in the order the flow reaches them (breadth first from the trigger).
  const stepIndex = useMemo(() => {
    const m = new Map<string, number>();
    if (!shown) return m;
    const start = shown.nodes.find((n) => n.type === "trigger");
    const queue = start ? [start.id] : [];
    const seen = new Set(queue);
    let i = 0;
    while (queue.length) {
      const id = queue.shift()!;
      m.set(id, i++);
      for (const e of shown.edges.filter((x) => x.source === id)) if (!seen.has(e.target)) { seen.add(e.target); queue.push(e.target); }
    }
    for (const n of shown.nodes) if (!m.has(n.id)) m.set(n.id, i++);
    return m;
  }, [shown]);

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
        data: {
          node: n,
          summary: nodeSummary(n, lookup),
          problems: [...new Set([...problems, ...serverProblems].filter((p) => p.nodeId === n.id).map((p) => p.message))],
          status: stepStatus.get(n.id),
          free: HANDLES[n.type].filter((h) => !shown.edges.some((e) => e.source === n.id && (e.sourceHandle ?? null) === h)),
          index: stepIndex.get(n.id) ?? 0,
        },
      }));
    });
  }, [shown, lookup, problems, serverProblems, selected, readOnly, stepStatus, setRfNodes, stepIndex]);

  const rfEdges: AddEdgeType[] = useMemo(
    () =>
      (shown?.edges ?? []).map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle ?? null,
        selected: e.id === selectedEdge,
        deletable: !readOnly,
        animated: stepStatus.has(e.source) && stepStatus.has(e.target),
        type: "add" as const,
        data: { handle: e.sourceHandle ?? null },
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
    (set: EdgeChangeset<AddEdgeType>) => {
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

  const makeNode = (g: FlowGraph, type: Exclude<NodeType, "trigger">, position: { x: number; y: number }): FlowNode => {
    const base = { id: newNodeId(g, type), position };
    return type === "condition" || type === "branch"
      ? { ...base, type, conditions: { match: "all", rules: [] } }
      : type === "action"
        ? { ...base, type, action: defaultAction("comment", options) }
        : type === "approval"
          ? { ...base, type, approval: { approver: { kind: "lead" }, question: "Approve {{ticket.key}}?", timeoutHours: 72 } }
          : type === "wait"
            ? { ...base, type, wait: { mode: "duration", amount: 1, unit: "days" } }
            : { ...base, type: "end" };
  };
  const edgeId = (from: string, handle: string | null, to: string) => `e_${from}_${handle ?? "n"}_${to}`.slice(0, 40);
  type Handle = FlowGraph["edges"][number]["sourceHandle"];

  /** Add a step on a free exit of another step, then tidy the layout. */
  const addAfter = (fromId: string, handle: string | null, type: Exclude<NodeType, "trigger">) => {
    if (!graph || readOnly) return;
    const from = graph.nodes.find((n) => n.id === fromId);
    if (!from) return;
    const node = makeNode(graph, type, { x: from.position.x, y: from.position.y + 200 });
    edit((g) => autoLayout({ nodes: [...g.nodes, node], edges: [...g.edges, { id: edgeId(fromId, handle, node.id), source: fromId, target: node.id, sourceHandle: handle as Handle }] }));
    setSelected(node.id);
    setPendingFit(true);
  };

  /** Put a step in the middle of a connection: from → new → to. */
  const insertOn = (id: string, type: Exclude<NodeType, "trigger">) => {
    if (!graph || readOnly) return;
    const e = graph.edges.find((x) => x.id === id);
    if (!e) return;
    const node = makeNode(graph, type, { x: 0, y: 0 });
    const out = (HANDLES[node.type][0] ?? null) as Handle;
    edit((g) =>
      autoLayout({
        nodes: [...g.nodes, node],
        edges: [
          ...g.edges.filter((x) => x.id !== id),
          { id: edgeId(e.source, e.sourceHandle ?? null, node.id), source: e.source, target: node.id, sourceHandle: e.sourceHandle ?? null },
          { id: edgeId(node.id, out ?? null, e.target), source: node.id, target: e.target, sourceHandle: out },
        ],
      }),
    );
    setSelected(node.id);
    setPendingFit(true);
  };

  /** Palette click: under the selected step (or the last one), on its first free exit. */
  const addStep = (type: Exclude<NodeType, "trigger">) => {
    if (!graph || readOnly) return;
    const candidates = [graph.nodes.find((n) => n.id === selected), ...[...graph.nodes].reverse()].filter((n): n is FlowNode => !!n);
    for (const n of candidates) {
      const free = HANDLES[n.type].find((h) => !graph.edges.some((e) => e.source === n.id && (e.sourceHandle ?? null) === h));
      if (free !== undefined) return addAfter(n.id, free, type);
    }
    const last = graph.nodes[graph.nodes.length - 1];
    const node = makeNode(graph, type, { x: last.position.x + 320, y: last.position.y });
    edit((g) => ({ ...g, nodes: [...g.nodes, node] }));
    setSelected(node.id);
  };

  /** Palette drag: drop a step anywhere on the canvas, then connect it. */
  const { screenToFlowPosition, fitView } = useReactFlow();
  const onDrop = (ev: React.DragEvent) => {
    const type = ev.dataTransfer.getData("application/x-workloop-step") as Exclude<NodeType, "trigger">;
    if (!type || !graph || readOnly) return;
    ev.preventDefault();
    const p = screenToFlowPosition({ x: ev.clientX, y: ev.clientY });
    const node = makeNode(graph, type, { x: Math.round(p.x - 140), y: Math.round(p.y - 30) });
    edit((g) => ({ ...g, nodes: [...g.nodes, node] }));
    setSelected(node.id);
  };
  const tidy = () => {
    if (readOnly) return;
    edit((g) => autoLayout(g));
    setPendingFit(true);
  };
  const [pendingFit, setPendingFit] = useState(false);
  useEffect(() => {
    if (!pendingFit) return;
    const t = setTimeout(() => {
      void fitView({ padding: "48px", maxZoom: 1, duration: 250 });
      setPendingFit(false);
    }, 60);
    return () => clearTimeout(t);
  }, [pendingFit, fitView]);
  const canvasActions: CanvasActions = { readOnly, addAfter, insertOn };
  const { resolvedTheme } = useTheme();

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
                    try {
                      await remove.mutateAsync(flow.id);
                      router.push(`/p/${projectKey}/automations`);
                    } catch {
                      // The mutation's toast already says what went wrong.
                    }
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
              <div className="flex w-52 shrink-0 flex-col gap-3 overflow-y-auto border-r bg-column/40 p-3">
                <div>
                  <div className="text-sm font-semibold">Steps</div>
                  <p className="mt-0.5 text-xs text-muted-foreground">Click to add under the selected step, or drag onto the canvas.</p>
                </div>
                {ADDABLE.map((g) => (
                  <div key={g.group} className="space-y-1">
                    <div className="px-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{g.group}</div>
                    {g.types.map((t) => (
                      <button
                        key={t}
                        type="button"
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData("application/x-workloop-step", t);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onClick={() => addStep(t)}
                        className="flex w-full cursor-grab items-center gap-2.5 rounded-lg border border-transparent bg-card/0 p-1.5 text-left transition-colors hover:border-border hover:bg-card active:cursor-grabbing"
                        title={TYPE_META[t].hint}
                      >
                        <TypeIcon type={t} className="size-7" />
                        <span className="min-w-0">
                          <span className="block text-ui font-medium">{PALETTE_NAME[t]}</span>
                          <span className="line-clamp-2 block text-[11px] leading-snug text-muted-foreground">{TYPE_META[t].hint}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
                <p className="mt-auto rounded-lg border border-dashed p-2 text-[11px] leading-snug text-muted-foreground">
                  Use <span className="font-medium text-foreground">+</span> under a step or on a line to add one there. Delete removes the selected step.
                </p>
              </div>
            ) : null}
            {/* Canvas */}
            <div className="wl-flow group/flow relative min-w-0 flex-1" onDragOver={(e) => { if (!readOnly) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; } }} onDrop={onDrop}>
              <CanvasContext.Provider value={canvasActions}>
                <ReactFlow
                  nodes={rfNodes}
                  edges={rfEdges}
                  nodeTypes={nodeTypes}
                  edgeTypes={edgeTypes}
                  onNodesChange={onNodesChange}
                  onEdgesChange={onEdgesChange}
                  onConnect={onConnect}
                  onPaneClick={() => {
                    setSelected(null);
                    setSelectedEdge(null);
                  }}
                  className={resolvedTheme === "dark" ? "dark" : undefined}
                  fitView
                  fitViewOptions={{ padding: "48px", maxZoom: 1 }}
                  deleteKeyCode={readOnly ? null : ["Backspace", "Delete"]}
                  nodesConnectable={!readOnly}
                  proOptions={{ hideAttribution: true }}
                  minZoom={0.3}
                  maxZoom={1.5}
                >
                  <Background variant={BackgroundVariant.Dots} gap={18} size={1.2} />
                  <Controls showInteractive={false} position="bottom-left">
                    {!readOnly ? (
                      <ControlButton onClick={tidy} title="Tidy up the layout" aria-label="Tidy up the layout">
                        <Sparkles />
                      </ControlButton>
                    ) : null}
                  </Controls>
                  {shown.nodes.length >= 4 ? <MiniMap
                    position="top-right"
                    pannable
                    zoomable
                    ariaLabel="Map of the flow"
                    className="wl-minimap"
                    nodeBorderRadius={6}
                    nodeColor={(n) => TYPE_META[(n.data as StepNode["data"]).node.type].tint}
                    maskColor="color-mix(in oklab, var(--background) 70%, transparent)"
                    style={{ width: 150, height: 100 }}
                  /> : null}
                  <FitOnce count={rfNodes.length} />
                </ReactFlow>
              </CanvasContext.Provider>
              {shown.nodes.length === 1 && !readOnly ? (
                <div className="pointer-events-none absolute top-4 left-1/2 z-10 -translate-x-1/2 rounded-xl border bg-card/95 px-4 py-3 text-center shadow-sm backdrop-blur">
                  <p className="text-sm font-medium">Now add what happens next</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">Press + under the trigger, or pick a step on the left.</p>
                </div>
              ) : null}
              {allProblems.length ? (
                <div className="absolute top-3 left-1/2 z-10 max-w-[70%] -translate-x-1/2 rounded-lg border bg-card px-3 py-2 text-xs shadow-lg">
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
                  <div className="flex items-start gap-3 border-b pb-3">
                    <TypeIcon type={selNode.type} />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold tracking-wide uppercase" style={{ color: TYPE_META[selNode.type].tint }}>
                        {selNode.type === "trigger" ? "Trigger" : `Step ${stepIndex.get(selNode.id) ?? ""}`}
                      </div>
                      <h2 className="truncate text-sm font-semibold">{nodeTitle(selNode)}</h2>
                      <p className="text-xs text-muted-foreground">{TYPE_META[selNode.type].hint}</p>
                    </div>
                    <Button variant="ghost" size="icon-xs" onClick={() => setSelected(null)} aria-label="Close">
                      <X />
                    </Button>
                  </div>
                  <NodeSettings node={selNode} o={options} triggerKind={trig?.kind} disabled={readOnly} onChange={(n) => edit((g) => ({ ...g, nodes: g.nodes.map((x) => (x.id === n.id ? n : x)) }))} />
                  {!readOnly && selNode.type !== "trigger" ? (
                    <Button variant="outline" size="sm" className="w-full text-destructive hover:text-destructive" onClick={() => onNodesChange(new NodeChangeset<StepNode>([{ type: "remove", id: selNode.id }]))}>
                      <Trash2 /> Delete this step
                    </Button>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-4 text-ui">
                  <div>
                    <h2 className="text-sm font-semibold">{flow.name}</h2>
                    {flow.description ? <p className="mt-1 text-xs text-muted-foreground">{flow.description}</p> : null}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border p-2.5">
                      <div className="text-[11px] text-muted-foreground">Steps</div>
                      <div className="text-lg font-semibold tabular-nums">{shown.nodes.length - 1}</div>
                    </div>
                    <div className="rounded-lg border p-2.5">
                      <div className="text-[11px] text-muted-foreground">Status</div>
                      <div className="text-lg font-semibold">{flow.enabled ? "On" : "Off"}</div>
                    </div>
                  </div>
                  <ol className="space-y-1.5">
                    {[...shown.nodes].sort((x, y) => (stepIndex.get(x.id) ?? 0) - (stepIndex.get(y.id) ?? 0)).map((n) => (
                      <li key={n.id}>
                        <button type="button" onClick={() => setSelected(n.id)} className="flex w-full items-center gap-2 rounded-md p-1 text-left hover:bg-accent">
                          <TypeIcon type={n.type} className="size-6 [&_svg]:size-3" />
                          <span className="min-w-0 flex-1 truncate text-xs">{nodeTitle(n)}</span>
                        </button>
                      </li>
                    ))}
                  </ol>
                  <ul className="space-y-1.5 border-t pt-3 text-xs text-muted-foreground">
                    <li>Changes show in ticket history as &quot;Workloop · {flow.name}&quot;.</li>
                    <li>New flows start switched off. Try a dry run, then turn it on.</li>
                    <li>A flow that would start itself again on the same ticket is stopped, and admins are told.</li>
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

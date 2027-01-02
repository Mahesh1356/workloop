"use client";


import { siteOrigin } from "@/lib/client/site-url";
import "@xyflow/react/dist/style.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Background,
  BackgroundVariant,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  useViewport,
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
  Info,
  LayoutTemplate,
  Loader2,
  Map as MapIcon,
  Maximize,
  Minus,
  Plus,
  Check,
  Redo2,
  Undo2,
  MoreHorizontal,
  Save,
  Sparkles,
  Trash2,
  Webhook,
  Workflow,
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
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ApiClientError } from "@/lib/client/api";
import { relativeTime } from "@/lib/shared/dates";
import { useProject } from "@/components/projects/hooks";
import { useProjectMeta } from "@/components/items/hooks/queries";
import { useChannels } from "@/components/integrations/channel-hooks";
import { useProjectForms } from "@/components/forms/hooks";
import { HANDLES, autoLayout, checkGraph, ghostId, layoutPositions, newNodeId, nodeTitle, triggerOf, type FlowGraph, type FlowNode, type GraphProblem, type NodeType } from "@/lib/shared/automations/graph";
import { nodeSummary, type Lookup } from "./describe";
import { useDeleteFlow, useDraftAction, useDryRun, useFlow, useNewHookAddress, useSaveAsTemplate, useSaveFlow, useTemplateGraph, type RunStep } from "./hooks";
import { TemplatesDialog } from "./templates-dialog";
import { appendTemplate } from "@/lib/shared/automations/templates";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ActionKindPicker, NodeSettings, defaultAction, type Options } from "./node-settings";
import { ADDABLE, AddEdge, CanvasContext, GhostSlot, PALETTE_NAME, StepCard, TYPE_META, TypeIcon, type CanvasNode, type GhostNode, type AddEdgeType, type CanvasActions } from "./canvas-parts";
import { RunsPanel, StepList } from "./runs";
import { historyKey, newHistory, recordChange, redoStep, undoStep, type History } from "./history";

/**
 * The flow canvas (React Flow): palette on the left, the flow in the middle, the selected
 * step's settings on the right. Changes stay local until Save; the page checks for
 * changes made elsewhere (another person, or someone's AI) every few seconds.
 */

const nodeTypes = { step: StepCard, ghost: GhostSlot };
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
  const tplGraph = useTemplateGraph(projectKey);
  const [importOpen, setImportOpen] = useState(false);
  // A template waiting for "replace or add?" when the flow already has steps.
  const [incoming, setIncoming] = useState<{ name: string; graph: FlowGraph } | null>(null);

  const [graph, setGraph] = useState<FlowGraph | null>(null);
  const [name, setName] = useState("");
  const [dirty, setDirty] = useState(false);
  const [baseVersion, setBaseVersion] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const [showMap, setShowMap] = useState(false);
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

  const [rfNodes, setRfNodes, onRfNodesChange] = useNodesState<CanvasNode>([]);
  useEffect(() => {
    if (!shown) return;
    setRfNodes((prev) => {
      const old = new Map(prev.map((p) => [p.id, p]));
      const steps: CanvasNode[] = shown.nodes.map((n) => ({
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
      }) as CanvasNode);
      return readOnly ? steps : [...steps, ...ghostNodes(shown).map((g) => ({ ...(old.get(g.id) ?? {}), ...g }) as CanvasNode)];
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
        markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: "var(--wl-edge)" },
        data: { handle: e.sourceHandle ?? null },
      }) as AddEdgeType).concat(
        readOnly || !shown
          ? []
          : ghostNodes(shown).map((g) => ({
              id: `edge:${g.id}`,
              source: g.data.parent,
              target: g.id,
              sourceHandle: g.data.handle,
              selectable: false,
              deletable: false,
              type: "add" as const,
              data: { handle: g.data.handle, ghost: true },
            })),
      ),
    [shown, selectedEdge, readOnly, stepStatus],
  );

  // Undo and redo: every change to the steps is kept (typing in a field counts as one change
  // per pause). History lasts while the page is open, across saves; undoing marks the flow unsaved.
  const history = useRef<History<FlowGraph>>(newHistory());
  const [counts, setCounts] = useState({ undo: 0, redo: 0 });
  const bump = () => setCounts({ undo: history.current.past.length, redo: history.current.future.length });
  const edit = useCallback((fn: (g: FlowGraph) => FlowGraph) => {
    setGraph((g) => {
      if (!g) return g;
      const next = fn(g);
      if (next !== g) history.current = recordChange(history.current, g, Date.now());
      return next;
    });
    setDirty(true);
    setServerProblems([]);
    queueMicrotask(bump);
  }, []);
  // Undo and redo read the graph as shown (not inside a state updater, which React may run twice).
  const shownGraph = useRef(graph);
  useEffect(() => {
    shownGraph.current = graph;
  }, [graph]);
  const undo = useCallback(() => {
    const g = shownGraph.current;
    const step = g ? undoStep(history.current, g) : null;
    if (!step) return;
    history.current = step.history;
    shownGraph.current = step.state;
    setGraph(step.state);
    setDirty(true);
    bump();
  }, []);
  const redo = useCallback(() => {
    const g = shownGraph.current;
    const step = g ? redoStep(history.current, g) : null;
    if (!step) return;
    history.current = step.history;
    shownGraph.current = step.state;
    setGraph(step.state);
    setDirty(true);
    bump();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
      const k = historyKey(e, typing);
      if (k) { e.preventDefault(); if (k === "undo") undo(); else redo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  const onNodesChange = useCallback(
    (set: NodeChangeset<CanvasNode>) => {
      const all = set.toArray();
      onRfNodesChange(new NodeChangeset<CanvasNode>(all.filter((c) => c.type !== "remove" && c.type !== "select")));
      const changes = all.filter((c) => !("id" in c) || !String(c.id).startsWith("ghost:"));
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
      void fitView({ padding: { top: "48px", right: "48px", bottom: "104px", left: "48px" }, maxZoom: 1, duration: 250 });
      setPendingFit(false);
    }, 60);
    return () => clearTimeout(t);
  }, [pendingFit, fitView]);
  const canvasActions: CanvasActions = {
    readOnly,
    addAfter,
    insertOn,
    remove: (id) => onNodesChange(new NodeChangeset<CanvasNode>([{ type: "remove", id }])),
    select: (id) => setSelected(id),
  };
  const { resolvedTheme } = useTheme();

  /** Put a template's steps into this flow, in place of what's there or after it. Undo takes it back. */
  const applyTemplate = (t: { name: string; graph: FlowGraph }, how: "replace" | "add") => {
    if (how === "replace") {
      edit(() => autoLayout(t.graph));
      if (flow && (name.trim() === "" || name === "New flow")) setName(t.name);
      toast.success(`Loaded "${t.name}". Save to keep it, or undo.`);
    } else {
      const next = graph ? appendTemplate(graph, t.graph) : null;
      if (!next) {
        toast.error("Every step in this flow already leads somewhere, so there's nowhere to add the template. Replace instead, or remove an end step first.");
        return;
      }
      edit(() => next);
      toast.success(`Added the steps of "${t.name}". Save to keep them, or undo.`);
    }
    setSelected(null);
  };
  const pickTemplate = async (template: string) => {
    const t = await tplGraph.mutateAsync({ template });
    if (!graph || graph.nodes.length <= 1) applyTemplate(t, "replace");
    else setIncoming(t);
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
  const hookUrl = newHook ? `${siteOrigin()}/api/v1/automations/hooks/${newHook}` : null;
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
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: "var(--tone-green)" }} aria-hidden>
          <Workflow className="size-4" />
        </span>
        <div className="min-w-0">
          <Input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setDirty(true);
            }}
            disabled={!canManage}
            className="h-7 w-56 border-transparent bg-transparent px-1 text-sm font-semibold shadow-none hover:border-input focus-visible:border-input md:w-80"
            aria-label="Flow name"
          />
          <div className="flex flex-wrap items-center gap-1.5 px-1 text-xs text-muted-foreground">
            <span>{dirty ? "Unsaved changes" : `Last saved ${relativeTime(flow.updated_at)}`}</span>
            <span aria-hidden>·</span>
            {flow.enabled ? <Badge variant="success" className="h-4 px-1.5 text-[10px]">On</Badge> : <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">Off</Badge>}
            {flow.made_by_ai ? (
              <Badge variant="info" className="h-4 px-1.5 text-[10px]">
                <Bot /> Made by AI{flow.enabled ? "" : ", not on yet"}
              </Badge>
            ) : null}
            {flow.health === "loop" ? <Badge variant="danger" className="h-4 px-1.5 text-[10px]">Loop found</Badge> : flow.health === "error" ? <Badge variant="danger" className="h-4 px-1.5 text-[10px]">Last run failed</Badge> : null}
          </div>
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
            {dirty || name !== flow.name ? (
              <Button size="sm" onClick={() => doSave()} disabled={save.isPending}>
                {save.isPending ? <Loader2 className="animate-spin" /> : <Save />} Save changes
              </Button>
            ) : (
              <Button size="sm" variant="ghost" disabled className="text-muted-foreground disabled:opacity-100">
                <Check /> Saved
              </Button>
            )}
            <label className="flex items-center gap-2 pl-1 text-xs text-muted-foreground">
              <Switch checked={flow.enabled} pending={save.isPending && save.variables?.enabled !== undefined} disabled={save.isPending || dirty} onCheckedChange={(v) => doSave({ enabled: v })} aria-label="Flow on or off" />
              {dirty ? "Save first" : flow.enabled ? "On" : "Off"}
            </label>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="More">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setImportOpen(true)}>
                  <LayoutTemplate /> Import a template
                </DropdownMenuItem>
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
        <Banner variant="warning">
          This flow was changed somewhere else while you were editing.
          <Button size="xs" variant="outline" onClick={() => { setDirty(false); setBaseVersion(null); }}>Reload</Button>
          <Button size="xs" variant="ghost" onClick={() => doSave()}>Keep mine</Button>
        </Banner>
      ) : null}
      {flow.draft_graph ? (
        <Banner variant="info">
          <Bot className="size-4" /> A change made through the AI connection is waiting. The flow keeps running as it was until someone uses it.
          <Button size="xs" variant="outline" onClick={() => setShowDraft((v) => !v)}>{showDraft ? "Show current" : "Preview"}</Button>
          {canManage ? (
            <>
              <Button size="xs" disabled={draft.isPending} aria-busy={(draft.isPending && draft.variables?.action === "use") || undefined} onClick={() => draft.mutate({ action: "use", version: flow.version }, { onSuccess: () => { setShowDraft(false); setBaseVersion(null); } })}>Use this version</Button>
              <Button size="xs" variant="ghost" disabled={draft.isPending} aria-busy={(draft.isPending && draft.variables?.action === "discard") || undefined} onClick={() => draft.mutate({ action: "discard", version: flow.version }, { onSuccess: () => setShowDraft(false) })}>Discard</Button>
            </>
          ) : null}
        </Banner>
      ) : null}
      {hookUrl ? (
        <Banner variant="success">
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
          <div className="relative hidden h-[calc(100dvh-13rem)] min-h-[480px] md:flex">
            {/* Steps to add: a slim rail of icons. Click adds under the selected step; drag drops one on the canvas. */}
            {!readOnly ? (
              <div className="flex w-14 shrink-0 flex-col items-center gap-1 border-r bg-background py-3">
                <span className="mb-1 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">Add</span>
                {ADDABLE.map((g, gi) => (
                  <div key={g.group} className="flex flex-col items-center gap-1">
                    {gi > 0 ? <Separator className="my-1.5 w-6!" /> : null}
                    {g.types.map((t) => (
                      <Tooltip key={t}>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-lg"
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData("application/x-workloop-step", t);
                              e.dataTransfer.effectAllowed = "move";
                            }}
                            onClick={() => addStep(t)}
                            className="cursor-grab active:cursor-grabbing"
                            aria-label={`Add ${PALETTE_NAME[t]}`}
                          >
                            <TypeIcon type={t} />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="right" className="max-w-56">
                          <div className="font-medium">{PALETTE_NAME[t]}</div>
                          <div className="opacity-80">{TYPE_META[t].hint} Click to add, or drag onto the canvas.</div>
                        </TooltipContent>
                      </Tooltip>
                    ))}
                  </div>
                ))}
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
                  fitViewOptions={{ padding: { top: "48px", right: "48px", bottom: "104px", left: "48px" }, maxZoom: 1, minZoom: 0.55 }}
                  deleteKeyCode={readOnly ? null : ["Backspace", "Delete"]}
                  nodesConnectable={!readOnly}
                  proOptions={{ hideAttribution: true }}
                  minZoom={0.3}
                  maxZoom={1.5}
                >
                  <Background variant={BackgroundVariant.Dots} gap={16} size={1.4} />
                  <FlowToolbar readOnly={readOnly} onTidy={tidy} showMap={showMap} onToggleMap={() => setShowMap((v) => !v)} onUndo={undo} onRedo={redo} canUndo={!readOnly && counts.undo > 0} canRedo={!readOnly && counts.redo > 0} />
                  {showMap ? <MiniMap
                    position="bottom-left"
                    pannable
                    zoomable
                    ariaLabel="Map of the flow"
                    className="wl-minimap"
                    nodeBorderRadius={6}
                    nodeColor="color-mix(in oklab, var(--foreground) 22%, transparent)"
                    maskColor="color-mix(in oklab, var(--background) 60%, transparent)"
                    style={{ width: 140, height: 92 }}
                  /> : null}
                  <FitOnce count={rfNodes.length} />
                </ReactFlow>
              </CanvasContext.Provider>
              {shown.nodes.length === 1 && !readOnly ? (
                <Card className="absolute top-4 left-1/2 z-10 w-80 -translate-x-1/2 gap-1 px-4 py-3 text-center shadow-md">
                  <CardTitle className="text-sm">Now add what happens next</CardTitle>
                  <CardDescription className="text-xs">Press + under the trigger, or pick a step from the icons on the left.</CardDescription>
                  <Button size="xs" variant="outline" className="mx-auto mt-1.5" onClick={() => setImportOpen(true)}>
                    <LayoutTemplate /> Start from a template
                  </Button>
                </Card>
              ) : null}
              {allProblems.length ? (
                <Alert variant="destructive" className="absolute top-3 left-1/2 z-10 w-auto max-w-[70%] -translate-x-1/2 bg-card">
                  <AlertTriangle />
                  <AlertTitle>
                    {allProblems.length} {allProblems.length === 1 ? "thing" : "things"} to fix before this can be saved
                  </AlertTitle>
                  <AlertDescription>
                    <ul className="list-disc pl-4">
                      {allProblems.slice(0, 4).map((p, i) => (
                        <li key={i}>{p.message}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              ) : null}
            </div>
            {/* About this flow, tucked away in the corner. */}
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="icon-sm" className="absolute top-3 right-3 z-10 bg-card" aria-label="About this flow" style={{ right: dryResult || selNode ? (selNode ? "23rem" : "21rem") : undefined }}>
                  <Info />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 space-y-3 text-ui">
                <div>
                  <div className="font-semibold">{flow.name}</div>
                  {flow.description ? <p className="mt-1 text-xs text-muted-foreground">{flow.description}</p> : null}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {shown.nodes.length - 1} {shown.nodes.length === 2 ? "step" : "steps"} · {flow.enabled ? "On" : "Off"}
                  </p>
                </div>
                <ul className="space-y-1.5 border-t pt-3 text-xs text-muted-foreground">
                  <li>Changes show in ticket history as &quot;Workloop · {flow.name}&quot;.</li>
                  <li>New flows start switched off. Try a dry run, then turn it on.</li>
                  <li>A flow that would start itself again on the same ticket is stopped, and admins are told.</li>
                </ul>
              </PopoverContent>
            </Popover>
            {/* Side panel: only while a step is selected or a dry run is shown. */}
            {dryResult && !selNode ? (
              <aside className="flex w-80 shrink-0 flex-col border-l bg-background" data-wl-panel-open>
                <div className="flex items-center justify-between border-b px-4 py-3">
                  <h2 className="text-sm font-semibold">Dry run{dryResult.ticket ? ` on ${dryResult.ticket}` : ""}</h2>
                  <Button variant="ghost" size="icon-xs" onClick={() => setDryResult(null)} aria-label="Close">
                    <X />
                  </Button>
                </div>
                <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:block!">
                  <div className="space-y-3 p-4">
                    <p className="text-xs text-muted-foreground">Nothing was changed. This is what the flow would do now.</p>
                    <StepList steps={dryResult.steps} graph={shown} />
                    {dryResult.error ? <p className="text-xs text-destructive">{dryResult.error}</p> : null}
                  </div>
                </ScrollArea>
              </aside>
            ) : selNode ? (
              <aside className="flex w-[22rem] shrink-0 flex-col border-l bg-background" data-wl-panel-open style={{ "--tint": TYPE_META[selNode.type].tint } as React.CSSProperties}>
                {/* Header in the step's colour: its icon, its name (click to rename) and what it does. */}
                <div className="border-b bg-[color-mix(in_oklab,var(--tint)_7%,var(--background))] px-4 pt-3.5 pb-3">
                  <div className="flex items-start gap-3">
                    <TypeIcon type={selNode.type} className="mt-0.5 size-9 [&_svg]:size-[18px]" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-medium text-muted-foreground">{selNode.type === "trigger" ? "Trigger" : `Step ${stepIndex.get(selNode.id) ?? ""} · ${TYPE_META[selNode.type].label}`}</div>
                      <Input
                        value={selNode.label ?? ""}
                        placeholder={nodeTitle({ ...selNode, label: undefined } as FlowNode)}
                        disabled={readOnly}
                        onChange={(e) => edit((g) => ({ ...g, nodes: g.nodes.map((x) => (x.id === selNode.id ? ({ ...x, label: e.target.value || undefined } as FlowNode) : x)) }))}
                        className="-ml-1.5 h-8 border-transparent bg-transparent px-1.5 text-base font-semibold shadow-none placeholder:text-foreground hover:border-input focus-visible:border-primary/60 focus-visible:bg-background focus-visible:ring-primary/15 dark:bg-transparent"
                        aria-label="Step name"
                      />
                    </div>
                    <Button variant="ghost" size="icon-xs" onClick={() => setSelected(null)} aria-label="Close">
                      <X />
                    </Button>
                  </div>
                  <div className="mt-2 flex items-center gap-2 pl-12">
                    {selNode.type === "action" ? (
                      <ActionKindPicker a={selNode.action} o={options} disabled={readOnly} onChange={(a) => edit((g) => ({ ...g, nodes: g.nodes.map((x) => (x.id === selNode.id ? ({ ...x, action: a } as FlowNode) : x)) }))} />
                    ) : (
                      <span className="text-xs text-muted-foreground">{TYPE_META[selNode.type].hint}</span>
                    )}
                  </div>
                </div>
                <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:block!">
                  <NodeSettings node={selNode} o={options} triggerKind={trig?.kind} disabled={readOnly} onChange={(n) => edit((g) => ({ ...g, nodes: g.nodes.map((x) => (x.id === n.id ? n : x)) }))} />
                </ScrollArea>
                {!readOnly && selNode.type !== "trigger" ? (
                  <div className="border-t px-4 py-2.5">
                    <Button variant="ghost" size="sm" className="w-full justify-start text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => onNodesChange(new NodeChangeset<CanvasNode>([{ type: "remove", id: selNode.id }]))}>
                      <Trash2 /> Delete step
                    </Button>
                  </div>
                ) : null}
              </aside>
            ) : null}
          </div>
        </>
      )}
      <TemplatesDialog open={importOpen} onOpenChange={setImportOpen} projectKey={projectKey} onPick={pickTemplate} />
      <AlertDialog open={!!incoming} onOpenChange={(v) => !v && setIncoming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>This flow already has steps</AlertDialogTitle>
            <AlertDialogDescription>
              Replace them with &ldquo;{incoming?.name}&rdquo;, trigger included, or add its steps after the last step of this flow? Nothing is saved until you press Save, and Undo takes it back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button variant="outline" onClick={() => { if (incoming) applyTemplate(incoming, "add"); setIncoming(null); }}>
              Add its steps
            </Button>
            <AlertDialogAction onClick={() => { if (incoming) applyTemplate(incoming, "replace"); setIncoming(null); }}>Replace</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** The "+" slots for named exits that lead nowhere yet, placed where the tidy layout keeps room for them. */
function ghostNodes(g: FlowGraph): GhostNode[] {
  const laid = layoutPositions(g);
  if (!laid) return [];
  const out: GhostNode[] = [];
  for (const n of g.nodes) {
    for (const h of HANDLES[n.type]) {
      if (!h || g.edges.some((e) => e.source === n.id && (e.sourceHandle ?? null) === h)) continue;
      const id = ghostId(n.id, h);
      const slot = laid.get(id);
      const base = laid.get(n.id);
      if (!slot || !base) continue;
      out.push({ id, type: "ghost", position: { x: n.position.x + slot.x - base.x, y: n.position.y + slot.y - base.y }, draggable: false, selectable: false, deletable: false, data: { parent: n.id, handle: h } });
    }
  }
  return out;
}

/** The floating toolbar under the canvas: zoom, fit, tidy and the map. */
function FlowToolbar({ readOnly, onTidy, showMap, onToggleMap, onUndo, onRedo, canUndo, canRedo }: { readOnly: boolean; onTidy: () => void; showMap: boolean; onToggleMap: () => void; onUndo: () => void; onRedo: () => void; canUndo: boolean; canRedo: boolean }) {
  const { zoomIn, zoomOut, zoomTo, fitView } = useReactFlow();
  const { zoom } = useViewport();
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  const tool = (label: string, icon: React.ReactNode, onClick: () => void, pressed?: boolean, disabled?: boolean) => (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant={pressed ? "secondary" : "ghost"} size="icon-xs" onClick={onClick} aria-label={label} aria-pressed={pressed} disabled={disabled}>
          {icon}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  );
  return (
    <Panel position="bottom-center" className="mb-4!">
      <div className="flex items-center gap-0.5 rounded-xl border bg-card p-1 shadow-md">
        {!readOnly ? (
          <>
            {tool(`Undo (${mac ? "⌘" : "Ctrl+"}Z)`, <Undo2 />, onUndo, false, !canUndo)}
            {tool(`Redo (${mac ? "⇧⌘" : "Ctrl+Shift+"}Z)`, <Redo2 />, onRedo, false, !canRedo)}
            <Separator orientation="vertical" className="mx-1 h-5!" />
          </>
        ) : null}
        {tool("Zoom out", <Minus />, () => void zoomOut({ duration: 200 }))}
        <Button variant="ghost" size="sm" className="h-7 w-14 px-0 text-xs tabular-nums" onClick={() => void zoomTo(1, { duration: 200 })} aria-label="Zoom to 100%">
          {Math.round(zoom * 100)}%
        </Button>
        {tool("Zoom in", <Plus />, () => void zoomIn({ duration: 200 }))}
        <Separator orientation="vertical" className="mx-1 h-5!" />
        {tool("Fit the flow on screen", <Maximize />, () => void fitView({ padding: { top: "48px", right: "48px", bottom: "104px", left: "48px" }, maxZoom: 1, duration: 300 }))}
        {!readOnly ? tool("Tidy up the layout", <Sparkles />, onTidy) : null}
        {tool(showMap ? "Hide the map" : "Show a map of the flow", <MapIcon />, onToggleMap, showMap)}
      </div>
    </Panel>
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
    const fit = () => void fitView({ padding: { top: "48px", right: "48px", bottom: "104px", left: "48px" }, maxZoom: 1, minZoom: 0.55, duration: 0 });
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

function Banner({ variant, children }: { variant: "warning" | "info" | "success"; children: React.ReactNode }) {
  return (
    <Alert variant={variant} className="flex flex-wrap items-center gap-2 rounded-none border-x-0 border-t-0 px-4 py-2">
      {children}
    </Alert>
  );
}

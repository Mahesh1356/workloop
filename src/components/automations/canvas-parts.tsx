"use client";

import { createContext, useContext, type CSSProperties } from "react";
import { BaseEdge, EdgeLabelRenderer, Handle, Position, getSmoothStepPath, type Edge, type EdgeProps, type Node, type NodeProps } from "@xyflow/react";
import { AlertTriangle, Check, CircleStop, Clock, GitBranch, Hand, Loader2, Play, Plus, Split, X, Zap, type LucideIcon } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { HANDLES, nodeTitle, type FlowNode, type NodeType } from "@/lib/shared/automations/graph";
import type { RunStep } from "./hooks";

/**
 * The parts of the flow canvas: step cards, edges with a "+" to insert a step, and the
 * list of steps people can add. Each step type has its own icon and colour.
 */

export const TYPE_META: Record<NodeType, { icon: LucideIcon; label: string; tint: string; hint: string }> = {
  trigger: { icon: Zap, label: "When", tint: "var(--tone-blue)", hint: "What starts the flow." },
  condition: { icon: GitBranch, label: "Only if", tint: "var(--tone-yellow)", hint: "Go on only when the ticket matches." },
  branch: { icon: Split, label: "If / else", tint: "var(--tone-orange, var(--tone-yellow))", hint: "Two paths: one when it matches, one when it doesn't." },
  action: { icon: Play, label: "Do", tint: "var(--tone-green)", hint: "Change the ticket, notify people, post to chat, call a webhook." },
  approval: { icon: Hand, label: "Ask for approval", tint: "var(--tone-violet, var(--tone-blue))", hint: "Wait for a person's yes or no." },
  wait: { icon: Clock, label: "Wait", tint: "var(--tone-cyan, var(--tone-blue))", hint: "Wait for a time, or until the ticket matches." },
  end: { icon: CircleStop, label: "End", tint: "var(--muted-foreground)", hint: "Stop the flow here." },
};

/** The step types people add, in groups, for the palette and the "+" menus. */
export const ADDABLE: { group: string; types: Exclude<NodeType, "trigger">[] }[] = [
  { group: "Check", types: ["condition", "branch"] },
  { group: "Do", types: ["action", "approval"] },
  { group: "Timing", types: ["wait"] },
  { group: "Finish", types: ["end"] },
];

export const PALETTE_NAME: Record<Exclude<NodeType, "trigger">, string> = {
  condition: "Condition",
  branch: "If / else",
  action: "Action",
  approval: "Ask for approval",
  wait: "Wait",
  end: "End",
};

export const HANDLE_LABEL: Record<string, string> = { yes: "Yes", no: "No", approved: "Approved", rejected: "Rejected", timeout: "Timed out" };

/** What the canvas lets its cards and edges do. */
export type CanvasActions = {
  readOnly: boolean;
  /** Add a step on a free exit of a step. */
  addAfter: (from: string, handle: string | null, type: Exclude<NodeType, "trigger">) => void;
  /** Put a step in the middle of a connection. */
  insertOn: (edgeId: string, type: Exclude<NodeType, "trigger">) => void;
};
export const CanvasContext = createContext<CanvasActions>({ readOnly: true, addAfter: () => {}, insertOn: () => {} });

export type StepData = { node: FlowNode; summary: string; problems: string[]; status?: RunStep["status"]; free: (string | null)[]; index: number };
export type StepNode = Node<StepData, "step">;

export function TypeIcon({ type, className }: { type: NodeType; className?: string }) {
  const M = TYPE_META[type];
  return (
    <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg border bg-muted/50", className)} style={{ color: M.tint } as CSSProperties}>
      <M.icon className="size-4" />
    </span>
  );
}

/** A menu of the steps that can go here. */
export function AddMenu({ onPick, noEnd, children, label }: { onPick: (t: Exclude<NodeType, "trigger">) => void; noEnd?: boolean; children: React.ReactNode; label: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="w-60">
        <DropdownMenuLabel className="text-xs text-muted-foreground">{label}</DropdownMenuLabel>
        {ADDABLE.flatMap((g) => g.types)
          .filter((t) => !(noEnd && t === "end"))
          .map((t) => (
            <DropdownMenuItem key={t} onClick={() => onPick(t)} className="items-start gap-2.5 py-2">
              <TypeIcon type={t} className="size-7" />
              <span className="min-w-0">
                <span className="block text-ui font-medium">{PALETTE_NAME[t]}</span>
                <span className="block text-xs text-muted-foreground">{TYPE_META[t].hint}</span>
              </span>
            </DropdownMenuItem>
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const STATUS_ICON: Partial<Record<RunStep["status"], { icon: LucideIcon; tone: string; label: string }>> = {
  done: { icon: Check, tone: "var(--tone-green)", label: "Would run" },
  failed: { icon: X, tone: "var(--tone-red)", label: "Failed" },
  waiting: { icon: Loader2, tone: "var(--tone-yellow)", label: "Would wait" },
};

/** Where a step's exits sit along its bottom edge, as a share of its width. */
export function exitLeft(i: number, count: number) {
  return `${((i + 1) / (count + 1)) * 100}%`;
}

export function StepCard({ data, selected }: NodeProps<StepNode>) {
  const actions = useContext(CanvasContext);
  const n = data.node;
  const outs = HANDLES[n.type];
  const status = data.status ? STATUS_ICON[data.status] : undefined;
  const bad = data.problems.length > 0;
  const title = nodeTitle(n);
  const line = data.summary && data.summary !== title ? data.summary : TYPE_META[n.type].label;
  return (
    <div className="group/step relative w-[248px]">
      <div
        className={cn(
          "wl-step relative rounded-xl border bg-card text-left transition-[box-shadow,border-color]",
          "hover:border-foreground/25",
          selected && "border-foreground/50 ring-4 ring-foreground/[0.06]",
          bad && "border-[color:var(--tone-red)]",
        )}
      >
        {n.type !== "trigger" ? <Handle type="target" position={Position.Top} className="wl-handle" /> : null}
        <div className="flex items-center gap-3 px-3 py-2.5">
          <TypeIcon type={n.type} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] leading-5 font-semibold">{title}</div>
            <div className="truncate text-xs leading-4 text-muted-foreground">{line}</div>
          </div>
          {bad ? (
            <span title={data.problems.join("\n")}>
              <AlertTriangle className="size-4 shrink-0 text-[color:var(--tone-red)]" aria-label="Needs a fix" />
            </span>
          ) : status ? (
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full" style={{ background: status.tone }} title={status.label}>
              <status.icon className="size-3 text-white" />
            </span>
          ) : null}
        </div>
        {outs.map((h, i) => (
          <Handle key={h ?? "next"} id={h ?? undefined} type="source" position={Position.Bottom} className="wl-handle" style={{ left: exitLeft(i, outs.length) }} />
        ))}
      </div>
      {/* "+" under each exit that doesn't lead anywhere yet, named when the step has more than one. */}
      {!actions.readOnly && data.free.length ? (
        <div className="nodrag nopan absolute inset-x-0 top-full h-12">
          {outs.map((h, i) =>
            data.free.includes(h) ? (
              <div key={h ?? "next"} className="absolute top-3 flex -translate-x-1/2 flex-col items-center gap-1" style={{ left: exitLeft(i, outs.length) }}>
                <AddMenu label={h ? `Add a step for "${HANDLE_LABEL[h]}"` : "Add the next step"} onPick={(t) => actions.addAfter(n.id, h, t)}>
                  <button
                    type="button"
                    className="flex size-6 items-center justify-center rounded-full border bg-background text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground"
                    aria-label={h ? `Add a step for ${HANDLE_LABEL[h]}` : "Add the next step"}
                  >
                    <Plus className="size-3.5" />
                  </button>
                </AddMenu>
                {h ? <span className="text-[11px] whitespace-nowrap text-muted-foreground">{HANDLE_LABEL[h]}</span> : null}
              </div>
            ) : null,
          )}
        </div>
      ) : null}
    </div>
  );
}

export type AddEdgeType = Edge<{ handle: string | null }, "add">;

/** A connection with its exit's label and a "+" to put a step in between. */
export function AddEdge(props: EdgeProps<AddEdgeType>) {
  const actions = useContext(CanvasContext);
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, selected, animated, data } = props;
  const [path, labelX, labelY] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 12, offset: 20 });
  const h = data?.handle ?? null;
  return (
    <>
      <BaseEdge id={id} path={path} className={cn("wl-edge", selected && "wl-edge-selected", animated && "wl-edge-running")} />
      <EdgeLabelRenderer>
        {/* A named exit is labelled once, just above the step it leads to. */}
        {h ? (
          <span
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-full rounded-md border bg-background px-1.5 py-0.5 text-[11px] leading-4 font-medium whitespace-nowrap text-muted-foreground"
            style={{ left: targetX, top: targetY - 8 }}
          >
            {HANDLE_LABEL[h]}
          </span>
        ) : null}
        <div className="nodrag nopan pointer-events-auto absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1" style={{ left: labelX, top: labelY }}>
          {!actions.readOnly ? (
            <AddMenu label="Add a step here" noEnd onPick={(t) => actions.insertOn(id, t)}>
              <button
                type="button"
                className="flex size-5 items-center justify-center rounded-full border bg-background text-muted-foreground opacity-0 transition-opacity group-hover/flow:opacity-100 hover:text-foreground focus-visible:opacity-100 data-[state=open]:opacity-100"
                aria-label="Add a step here"
              >
                <Plus className="size-3" />
              </button>
            </AddMenu>
          ) : null}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

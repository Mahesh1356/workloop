"use client";

import { createContext, useContext, useState } from "react";
import { BaseEdge, EdgeLabelRenderer, Handle, Position, getSmoothStepPath, type Edge, type EdgeProps, type Node, type NodeProps } from "@xyflow/react";
import { AlertTriangle, Check, CircleStop, Clock, GitBranch, Hand, Loader2, Play, Plus, Split, X, Zap, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { HANDLES, nodeTitle, type FlowNode, type NodeType } from "@/lib/shared/automations/graph";
import type { RunStep } from "./hooks";

/**
 * The parts of the flow canvas: step cards, edges with a "+" to insert a step, and the
 * list of steps people can add. Each step type has its own icon and colour.
 */

export const TYPE_META: Record<NodeType, { icon: LucideIcon; label: string; hint: string }> = {
  trigger: { icon: Zap, label: "When", hint: "What starts the flow." },
  condition: { icon: GitBranch, label: "Only if", hint: "Go on only when the ticket matches." },
  branch: { icon: Split, label: "If / else", hint: "Two paths: one when it matches, one when it doesn't." },
  action: { icon: Play, label: "Do", hint: "Change the ticket, notify people, post to chat, call a webhook." },
  approval: { icon: Hand, label: "Ask for approval", hint: "Wait for a person's yes or no." },
  wait: { icon: Clock, label: "Wait", hint: "Wait for a time, or until the ticket matches." },
  end: { icon: CircleStop, label: "End", hint: "Stop the flow here." },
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
    <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-md border bg-muted text-muted-foreground", className)}>
      <M.icon className="size-4" />
    </span>
  );
}

/** A searchable list of the steps that can go here. */
export function AddMenu({ onPick, noEnd, children, label }: { onPick: (t: Exclude<NodeType, "trigger">) => void; noEnd?: boolean; children: React.ReactNode; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align="center" className="w-64 p-0">
        <Command>
          <CommandInput placeholder={label} />
          <CommandList>
            <CommandEmpty>No step matches.</CommandEmpty>
            {ADDABLE.map((g) => {
              const types = g.types.filter((t) => !(noEnd && t === "end"));
              return types.length ? (
                <CommandGroup key={g.group} heading={g.group}>
                  {types.map((t) => {
                    const Icon = TYPE_META[t].icon;
                    return (
                      <CommandItem
                        key={t}
                        value={`${PALETTE_NAME[t]} ${TYPE_META[t].hint}`}
                        onSelect={() => {
                          setOpen(false);
                          onPick(t);
                        }}
                      >
                        <Icon />
                        <div className="min-w-0">
                          <div>{PALETTE_NAME[t]}</div>
                          <div className="text-xs text-muted-foreground">{TYPE_META[t].hint}</div>
                        </div>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              ) : null;
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

const STATUS_ICON: Partial<Record<RunStep["status"], { icon: LucideIcon; variant: "success" | "danger" | "warning"; label: string }>> = {
  done: { icon: Check, variant: "success", label: "Would run" },
  failed: { icon: X, variant: "danger", label: "Failed" },
  waiting: { icon: Loader2, variant: "warning", label: "Would wait" },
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
      <Card className={cn("gap-0 py-3 transition-colors hover:border-ring/50", selected && "border-ring ring-3 ring-ring/20", bad && "border-destructive")}>
        {n.type !== "trigger" ? <Handle type="target" position={Position.Top} className="wl-handle" /> : null}
        <CardHeader className="grid-cols-[auto_1fr] items-center gap-x-3 gap-y-0 px-3 has-data-[slot=card-action]:grid-cols-[auto_1fr_auto]">
          <TypeIcon type={n.type} className="row-span-2" />
          <CardTitle className="truncate text-sm">{title}</CardTitle>
          {bad || status ? (
            <CardAction className="row-span-2 self-center">
              {bad ? (
                <span title={data.problems.join("\n")}>
                  <AlertTriangle className="size-4 text-destructive" aria-label="Needs a fix" />
                </span>
              ) : status ? (
                <Badge variant={status.variant} className="size-5 rounded-full p-0" title={status.label}>
                  <status.icon />
                </Badge>
              ) : null}
            </CardAction>
          ) : null}
          <CardDescription className="truncate text-xs">{line}</CardDescription>
        </CardHeader>
        {outs.map((h, i) => (
          <Handle key={h ?? "next"} id={h ?? undefined} type="source" position={Position.Bottom} className="wl-handle" style={{ left: exitLeft(i, outs.length) }} />
        ))}
      </Card>
      {/* "+" under each exit that doesn't lead anywhere yet, named when the step has more than one. */}
      {!actions.readOnly && data.free.length ? (
        <div className="nodrag nopan absolute inset-x-0 top-full h-12">
          {outs.map((h, i) =>
            data.free.includes(h) ? (
              <div key={h ?? "next"} className="absolute top-3 flex -translate-x-1/2 flex-col items-center gap-1" style={{ left: exitLeft(i, outs.length) }}>
                <AddMenu label={h ? `Add a step for "${HANDLE_LABEL[h]}"` : "Add the next step"} onPick={(t) => actions.addAfter(n.id, h, t)}>
                  <Button variant="outline" size="icon-xs" className="size-6 rounded-full text-muted-foreground" aria-label={h ? `Add a step for ${HANDLE_LABEL[h]}` : "Add the next step"}>
                    <Plus />
                  </Button>
                </AddMenu>
                {h ? <span className="text-xs whitespace-nowrap text-muted-foreground">{HANDLE_LABEL[h]}</span> : null}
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
          <Badge variant="outline" className="pointer-events-none absolute -translate-x-1/2 -translate-y-full bg-background text-muted-foreground" style={{ left: targetX, top: targetY - 8 }}>
            {HANDLE_LABEL[h]}
          </Badge>
        ) : null}
        <div className="nodrag nopan pointer-events-auto absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1" style={{ left: labelX, top: labelY }}>
          {!actions.readOnly ? (
            <AddMenu label="Add a step here" noEnd onPick={(t) => actions.insertOn(id, t)}>
              <Button
                variant="outline"
                size="icon-xs"
                className="size-5 rounded-full text-muted-foreground opacity-0 transition-opacity group-hover/flow:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
                aria-label="Add a step here"
              >
                <Plus />
              </Button>
            </AddMenu>
          ) : null}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

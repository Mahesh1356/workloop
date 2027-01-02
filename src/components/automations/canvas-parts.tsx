"use client";

import { createContext, useContext, useState } from "react";
import { BaseEdge, EdgeLabelRenderer, Handle, Position, getSmoothStepPath, type Edge, type EdgeProps, type Node, type NodeProps } from "@xyflow/react";
import { AlertTriangle, Check, CircleStop, Clock, GitBranch, Hand, Loader2, MoreHorizontal, Pencil, Play, Plus, Split, Trash2, X, Zap, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { HANDLES, nodeTitle, type FlowNode, type NodeType } from "@/lib/shared/automations/graph";
import type { RunStep } from "./hooks";

/**
 * The parts of the flow canvas: step cards, edges with a "+" to insert a step, and the
 * list of steps people can add. Each step type has its own icon and colour.
 */

export const TYPE_META: Record<NodeType, { icon: LucideIcon; label: string; hint: string; short: string; tint: string }> = {
  trigger: { short: "Starts the flow", tint: "var(--tone-green)", icon: Zap, label: "When", hint: "What starts the flow." },
  condition: { short: "Go on only if it matches", tint: "var(--tone-yellow)", icon: GitBranch, label: "Only if", hint: "Go on only when the ticket matches." },
  branch: { short: "Split into Yes and No", tint: "var(--tone-orange)", icon: Split, label: "If / else", hint: "Two paths: one when it matches, one when it doesn't." },
  action: { short: "Change, notify or post", tint: "var(--tone-blue)", icon: Play, label: "Do", hint: "Change the ticket, notify people, post to chat, call a webhook." },
  approval: { short: "Wait for a yes or no", tint: "var(--tone-violet)", icon: Hand, label: "Ask for approval", hint: "Wait for a person's yes or no." },
  wait: { short: "Pause for a time", tint: "var(--tone-cyan)", icon: Clock, label: "Wait", hint: "Wait for a time, or until the ticket matches." },
  end: { short: "Stop the flow", tint: "var(--tone-slate, var(--muted-foreground))", icon: CircleStop, label: "End", hint: "Stop the flow here." },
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
  /** Remove a step (not the trigger). */
  remove: (id: string) => void;
  /** Open a step's settings. */
  select: (id: string) => void;
};
export const CanvasContext = createContext<CanvasActions>({ readOnly: true, addAfter: () => {}, insertOn: () => {}, remove: () => {}, select: () => {} });

export type StepData = { node: FlowNode; summary: string; problems: string[]; status?: RunStep["status"]; free: (string | null)[]; index: number };
export type StepNode = Node<StepData, "step">;
export type GhostData = { parent: string; handle: string };
export type GhostNode = Node<GhostData, "ghost">;
export type CanvasNode = StepNode | GhostNode;

/** A step type's icon on a soft tile: a light wash of the step's colour with the icon in the full colour (the theme's .tint-square). */
export function TypeIcon({ type, className }: { type: NodeType; className?: string }) {
  const M = TYPE_META[type];
  return (
    <span className={cn("wl-tile flex size-7 shrink-0 items-center justify-center rounded-lg", className)} style={{ "--tint": M.tint } as React.CSSProperties}>
      <M.icon className="size-4" />
    </span>
  );
}

/** A searchable list of the steps that can go here, opened beside the "+" that asked for it. */
export function AddMenu({ onPick, noEnd, children, label }: { onPick: (t: Exclude<NodeType, "trigger">) => void; noEnd?: boolean; children: React.ReactNode; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent side="right" align="start" sideOffset={12} collisionPadding={16} className="w-80 overflow-hidden rounded-xl border p-0 shadow-xl">
        <Command>
          <CommandInput placeholder={label} />
          <CommandList className="max-h-80">
            <CommandEmpty>No step matches.</CommandEmpty>
            {ADDABLE.map((g) => {
              const types = g.types.filter((t) => !(noEnd && t === "end"));
              return types.length ? (
                <CommandGroup key={g.group} heading={g.group} className="[&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium">
                  {types.map((t) => (
                    <CommandItem
                      key={t}
                      value={`${PALETTE_NAME[t]} ${TYPE_META[t].hint}`}
                      onSelect={() => {
                        setOpen(false);
                        onPick(t);
                      }}
                      className="gap-3 rounded-lg px-2 py-2 data-[selected=true]:bg-accent"
                    >
                      <TypeIcon type={t} className="size-8" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium">{PALETTE_NAME[t]}</div>
                        <div className="line-clamp-2 text-xs text-muted-foreground">{TYPE_META[t].short}</div>
                      </div>
                    </CommandItem>
                  ))}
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

export function StepCard({ data, selected }: NodeProps<StepNode>) {
  const actions = useContext(CanvasContext);
  const n = data.node;
  const outs = HANDLES[n.type];
  const status = data.status ? STATUS_ICON[data.status] : undefined;
  const bad = data.problems.length > 0;
  const title = nodeTitle(n);
  const caption = data.summary && data.summary !== title ? data.summary : null;
  // Named exits that lead nowhere get their own "+" slot on a line (see GhostSlot); only the plain exit has one here.
  const free = actions.readOnly ? [] : data.free.filter((h) => h === null);
  return (
    <div className="flex w-[264px] flex-col items-center motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-200">
      {n.type !== "trigger" ? <Handle type="target" position={Position.Top} className="wl-handle" /> : null}
      {n.type === "trigger" ? (
        <div
          className={cn(
            "flex h-9 max-w-full items-center gap-2 rounded-full border-2 border-transparent px-4 text-sm font-semibold text-white",
            selected && "border-foreground/30",
            bad && "ring-2 ring-destructive",
          )}
          style={{ background: "var(--tone-green)" }}
        >
          <Zap className="size-4 shrink-0" />
          <span className="truncate">{title}</span>
        </div>
      ) : (
        <Card
          className={cn(
            "w-full flex-row items-start gap-2.5 rounded-xl border bg-card py-2.5 pr-1.5 pl-2.5 shadow-none transition-colors hover:border-foreground/25",
            selected && "border-primary hover:border-primary",
            bad && "border-destructive hover:border-destructive",
          )}
        >
          <TypeIcon type={n.type} />
          <div className="min-w-0 flex-1 pt-px">
            <p className="truncate text-[13px] leading-5 font-semibold" title={title}>{title}</p>
            {caption ? (
              <p className="line-clamp-2 text-xs leading-4 text-muted-foreground" title={caption}>
                {caption}
              </p>
            ) : null}
          </div>
          {bad ? (
            <span title={data.problems.join("\n")} className="pt-1">
              <AlertTriangle className="size-4 text-destructive" aria-label="Needs a fix" />
            </span>
          ) : status ? (
            <Badge variant={status.variant} className="mt-0.5 size-5 rounded-full p-0" title={status.label}>
              <status.icon />
            </Badge>
          ) : null}
          {!actions.readOnly ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-xs" className="nodrag -mt-0.5 size-7 text-muted-foreground" aria-label={`More for ${title}`}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem onClick={() => actions.select(n.id)}>
                  <Pencil /> Edit
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onClick={() => actions.remove(n.id)}>
                  <Trash2 /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </Card>
      )}
      {/* Every exit leaves from one point under the card; the lines split from there. */}
      {outs.map((h) => (
        <Handle key={h ?? "next"} id={h ?? undefined} type="source" position={Position.Bottom} className="wl-handle" />
      ))}
      {free.length ? (
        <div className="nodrag nopan absolute top-full left-1/2 mt-2 flex -translate-x-1/2 gap-1.5">
          {free.map((h) => (
            <AddMenu key={h ?? "next"} label={h ? `Add a step for "${HANDLE_LABEL[h]}"` : "Add the next step"} onPick={(t) => actions.addAfter(n.id, h, t)}>
              {h ? (
                <Button variant="outline" size="sm" className="h-6 gap-1 rounded-full px-2 text-xs text-muted-foreground shadow-xs" aria-label={`Add a step for ${HANDLE_LABEL[h]}`}>
                  <Plus className="size-3" /> {HANDLE_LABEL[h]}
                </Button>
              ) : (
                <Button variant="outline" size="icon-xs" className="size-6 rounded-md text-muted-foreground shadow-xs" aria-label="Add the next step">
                  <Plus />
                </Button>
              )}
            </AddMenu>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** The "+" at the end of a named exit (like Timed out) that leads nowhere yet. */
export function GhostSlot({ data }: NodeProps<GhostNode>) {
  const actions = useContext(CanvasContext);
  return (
    <div className="flex w-[264px] justify-center">
      <Handle type="target" position={Position.Top} className="wl-handle" />
      <AddMenu label={`Add a step for "${HANDLE_LABEL[data.handle]}"`} onPick={(t) => actions.addAfter(data.parent, data.handle, t)}>
        <Button variant="outline" size="icon-xs" className="nodrag size-7 rounded-md border-dashed bg-card text-muted-foreground shadow-xs hover:border-solid" aria-label={`Add a step for ${HANDLE_LABEL[data.handle]}`}>
          <Plus />
        </Button>
      </AddMenu>
    </div>
  );
}

export type AddEdgeType = Edge<{ handle: string | null; ghost?: boolean }, "add">;

/** A thin connection with an arrowhead, its exit named on a small pill in the middle of the drop, and a "+" to put a step in between. */
export function AddEdge(props: EdgeProps<AddEdgeType>) {
  const actions = useContext(CanvasContext);
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, selected, animated, data, markerEnd } = props;
  // Siblings share one horizontal run under their parent (below its "+" buttons), so the lines read as one trunk that splits.
  const centerY = Math.min(sourceY + 44, (sourceY + targetY) / 2);
  const [path] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 8, centerY });
  const h = data?.handle ?? null;
  const midY = (centerY + targetY) / 2;
  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={data?.ghost ? undefined : markerEnd} className={cn("wl-edge", data?.ghost && "wl-edge-ghost", selected && "wl-edge-selected", animated && "wl-edge-running")} />
      <EdgeLabelRenderer>
        <div className="nodrag nopan pointer-events-auto absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1" style={{ left: targetX, top: midY }}>
          {h ? (
            <Badge variant="secondary" className="rounded-full border-border font-normal text-muted-foreground">
              {HANDLE_LABEL[h]}
            </Badge>
          ) : null}
          {!actions.readOnly && !data?.ghost ? (
            <AddMenu label="Add a step here" noEnd onPick={(t) => actions.insertOn(id, t)}>
              <Button
                variant="outline"
                size="icon-xs"
                className={cn(
                  "size-5 rounded-full text-muted-foreground opacity-0 transition-opacity group-hover/flow:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100",
                  h && "absolute left-full ml-1",
                )}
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

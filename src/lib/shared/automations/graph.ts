import { z } from "zod";
import { priorities } from "../schemas";

/**
 * Automations (WL-32): the flow format shared by the engine, the canvas, the API and
 * the AI connection. A flow is a graph: one trigger node, then condition, branch,
 * action, approval, wait and end nodes joined by edges. Saved as JSON on the flow.
 *
 * Limits: 30 nodes per flow, waits up to 30 days. Ids of statuses, labels, people and
 * so on must belong to the flow's project; the server checks that when a flow is saved
 * and again when it runs.
 */

export const MAX_NODES = 30;
export const MAX_FLOWS_PER_PROJECT = 50;
export const MAX_WAIT_DAYS = 30;
export const BUSY_RUNS_PER_HOUR = 100;
/** A chain of flows starting each other stops here to protect the database (reported like a loop). */
export const CHAIN_CEILING = 100;

const id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/, "Use letters, digits, - or _ for ids");
const uuid = z.uuid();
const shortText = (max: number) => z.string().trim().max(max);

// ------------------------------------------------------------------ triggers

export const TRIGGERS = [
  { kind: "item.created", label: "Ticket created", group: "Tickets", hint: "A new ticket is added to the project." },
  { kind: "item.updated", label: "Ticket changed", group: "Tickets", hint: "Any field changes, or only the fields you pick." },
  { kind: "status.changed", label: "Status changed", group: "Tickets", hint: "A ticket moves to another status or status group." },
  { kind: "item.assigned", label: "Ticket assigned", group: "Tickets", hint: "Someone is assigned, or it's unassigned." },
  { kind: "item.commented", label: "New comment", group: "Tickets", hint: "Someone comments on a ticket." },
  { kind: "subtasks.done", label: "All sub-tasks done", group: "Tickets", hint: "The last open sub-task of a ticket is done." },
  { kind: "due.soon", label: "Due soon", group: "Time", hint: "A set time before a ticket's due date." },
  { kind: "item.overdue", label: "Overdue", group: "Time", hint: "An open ticket passes its due date." },
  { kind: "item.stale", label: "Stuck", group: "Time", hint: "A ticket hasn't changed for a number of days." },
  { kind: "schedule", label: "On a schedule", group: "Time", hint: "Every day, every week or every hour." },
  { kind: "manual", label: "Run by hand", group: "Other", hint: "From a ticket's More actions menu." },
  { kind: "form.submitted", label: "Form submitted", group: "Other", hint: "A form response becomes a ticket in this project." },
  { kind: "pr.activity", label: "Pull request", group: "Other", hint: "A linked pull request is opened, merged or closed (GitHub or Bitbucket)." },
  { kind: "sprint.started", label: "Sprint started", group: "Planning", hint: "A sprint in this project starts." },
  { kind: "sprint.completed", label: "Sprint completed", group: "Planning", hint: "A sprint in this project is completed." },
  { kind: "webhook", label: "Incoming webhook", group: "Other", hint: "Another app calls this flow's own address." },
] as const;
export type TriggerKind = (typeof TRIGGERS)[number]["kind"];
const TRIGGER_KINDS = TRIGGERS.map((t) => t.kind) as [TriggerKind, ...TriggerKind[]];

/** Triggers that start a run without a ticket. */
export const TICKETLESS_TRIGGERS: readonly TriggerKind[] = ["sprint.started", "sprint.completed", "schedule", "webhook"];

export const triggerSchema = z.object({
  kind: z.enum(TRIGGER_KINDS),
  /** item.updated: only these fields (empty = any). Custom fields as custom:<id>. */
  fields: z.array(z.string().regex(/^(title|status|priority|assignee|sprint|milestone|points|start_date|due_date|type|parent|blocked|hours|description|labels|custom:[0-9a-f-]{36})$/)).max(20).optional(),
  /** status.changed: to one of these statuses (empty = any). */
  toStatusIds: z.array(uuid).max(50).optional(),
  /** status.changed: to a status group. */
  toCategory: z.enum(["todo", "in_progress", "done"]).optional(),
  /** item.assigned: only to these people (empty = anyone). */
  assigneeIds: z.array(uuid).max(50).optional(),
  /** due.soon: how long before the due date. */
  before: z.object({ amount: z.number().int().min(1).max(365), unit: z.enum(["hours", "days"]) }).optional(),
  /** item.stale: days without a change, optionally only in these statuses. */
  days: z.number().int().min(1).max(365).optional(),
  statusIds: z.array(uuid).max(50).optional(),
  /** schedule */
  every: z.enum(["hour", "day", "weekday", "week"]).optional(),
  weekday: z.number().int().min(0).max(6).optional(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  timeZone: z.string().max(64).optional(),
  /** schedule: run once for every open ticket matching this WQL (empty = one run without a ticket). */
  wql: shortText(2000).optional(),
  /** schedule with wql: one run per matching ticket (otherwise one run with the list as {{schedule.list}}). */
  perTicket: z.boolean().optional(),
  /** form.submitted: only this form (empty = any form). */
  formId: uuid.optional(),
  /** pr.activity */
  prState: z.enum(["opened", "merged", "closed", "any"]).optional(),
});
export type TriggerSpec = z.infer<typeof triggerSchema>;

// ------------------------------------------------------------------ conditions

export const CONDITION_FIELDS = [
  { value: "status", label: "Status", type: "status" },
  { value: "category", label: "Status group", type: "category" },
  { value: "priority", label: "Priority", type: "priority" },
  { value: "type", label: "Type", type: "type" },
  { value: "assignee", label: "Assignee", type: "user" },
  { value: "reporter", label: "Reporter", type: "user" },
  { value: "labels", label: "Labels", type: "labels" },
  { value: "sprint", label: "Sprint", type: "sprint" },
  { value: "title", label: "Title", type: "text" },
  { value: "description", label: "Description", type: "text" },
  { value: "due_date", label: "Due date", type: "date" },
  { value: "points", label: "Story points", type: "number" },
  { value: "blocked", label: "Blocked", type: "bool" },
  { value: "parent", label: "Parent", type: "ticket" },
] as const;
export type ConditionField = (typeof CONDITION_FIELDS)[number]["value"];

export const CONDITION_OPS = ["is", "is_not", "in", "not_in", "is_empty", "is_not_empty", "contains", "not_contains", "gt", "lt", "before_days", "after_days"] as const;
export type ConditionOp = (typeof CONDITION_OPS)[number];

const condValue = z.union([z.string().max(500), z.number(), z.boolean(), z.array(z.string().max(200)).max(50), z.null()]);

export const conditionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("field"),
    field: z.string().regex(/^(status|category|priority|type|assignee|reporter|labels|sprint|title|description|due_date|points|blocked|parent|custom:[0-9a-f-]{36})$/),
    op: z.enum(CONDITION_OPS),
    value: condValue.optional(),
  }),
  /** Only in runs started by a change: the field changed (optionally from / to). */
  z.object({
    kind: z.literal("changed"),
    field: z.string().regex(/^(title|status|priority|assignee|sprint|milestone|points|start_date|due_date|type|parent|blocked|hours|description|labels|custom:[0-9a-f-]{36})$/),
    from: condValue.optional(),
    to: condValue.optional(),
  }),
  /** Who made the change that started the run. */
  z.object({
    kind: z.literal("actor"),
    is: z.enum(["person", "automation", "ai", "github", "bitbucket", "form", "system"]).optional(),
    userIds: z.array(uuid).max(50).optional(),
    not: z.boolean().optional(),
  }),
  /** The ticket matches a WQL query. */
  z.object({ kind: z.literal("wql"), query: shortText(2000).min(1) }),
]);
export type Condition = z.infer<typeof conditionSchema>;

export const conditionGroupSchema = z.object({
  match: z.enum(["all", "any"]).default("all"),
  rules: z.array(conditionSchema).max(20).default([]),
});
export type ConditionGroup = z.infer<typeof conditionGroupSchema>;

// ------------------------------------------------------------------ actions

export const ACTIONS = [
  { kind: "set_status", label: "Change status", group: "Ticket" },
  { kind: "assign", label: "Assign", group: "Ticket" },
  { kind: "set_priority", label: "Set priority", group: "Ticket" },
  { kind: "set_due_date", label: "Set due date", group: "Ticket" },
  { kind: "set_field", label: "Set a field", group: "Ticket" },
  { kind: "add_labels", label: "Add labels", group: "Ticket" },
  { kind: "remove_labels", label: "Remove labels", group: "Ticket" },
  { kind: "comment", label: "Add a comment", group: "Ticket" },
  { kind: "create_item", label: "Create a ticket or sub-task", group: "Ticket" },
  { kind: "move_sprint", label: "Move to a sprint", group: "Planning" },
  { kind: "move_unfinished", label: "Move unfinished tickets to the next sprint", group: "Planning" },
  { kind: "add_watchers", label: "Add watchers", group: "Ticket" },
  { kind: "notify", label: "Notify people", group: "Tell people" },
  { kind: "post_channel", label: "Post to a chat channel", group: "Tell people" },
  { kind: "webhook", label: "Call a webhook", group: "Other apps" },
] as const;
export type ActionKind = (typeof ACTIONS)[number]["kind"];

/** Who an action points at: a fixed person, or someone related to the ticket. */
export const personRef = z.union([
  z.object({ kind: z.literal("user"), userId: uuid }),
  z.object({ kind: z.enum(["assignee", "reporter", "lead", "trigger_user", "approver"]) }),
]);
export type PersonRef = z.infer<typeof personRef>;

export const actionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("set_status"), statusId: uuid }),
  z.object({
    kind: z.literal("assign"),
    mode: z.enum(["user", "reporter", "lead", "trigger_user", "unassign", "round_robin"]),
    userId: uuid.optional(),
    userIds: z.array(uuid).max(50).optional(),
  }),
  z.object({ kind: z.literal("set_priority"), priority: z.enum(priorities) }),
  z.object({ kind: z.literal("set_due_date"), mode: z.enum(["date", "in_days", "clear"]), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), days: z.number().int().min(-365).max(365).optional() }),
  z.object({
    kind: z.literal("set_field"),
    field: z.string().regex(/^(title|points|hours|blocked|start_date|type|milestone|custom:[0-9a-f-]{36})$/),
    value: condValue,
  }),
  z.object({ kind: z.literal("add_labels"), labelIds: z.array(uuid).min(1).max(20) }),
  z.object({ kind: z.literal("remove_labels"), labelIds: z.array(uuid).min(1).max(20) }),
  z.object({ kind: z.literal("comment"), text: shortText(5000).min(1) }),
  z.object({
    kind: z.literal("create_item"),
    title: shortText(500).min(1),
    description: shortText(5000).optional(),
    typeId: uuid.optional(),
    statusId: uuid.optional(),
    asSubtask: z.boolean().optional(),
    assignee: personRef.optional(),
    priority: z.enum(priorities).optional(),
  }),
  z.object({ kind: z.literal("move_sprint"), mode: z.enum(["active", "next", "backlog", "sprint"]), sprintId: uuid.optional() }),
  z.object({ kind: z.literal("move_unfinished") }),
  z.object({ kind: z.literal("add_watchers"), people: z.array(personRef).min(1).max(20) }),
  z.object({
    kind: z.literal("notify"),
    people: z.array(personRef).min(1).max(20),
    message: shortText(1000).min(1),
    email: z.boolean().optional(),
  }),
  z.object({ kind: z.literal("post_channel"), channelId: uuid, message: shortText(2000).min(1) }),
  z.object({
    kind: z.literal("webhook"),
    url: z.string().trim().url().max(2000),
    /** JSON body with smart values; empty sends the standard event body. */
    body: shortText(64_000).optional(),
  }),
]);
export type ActionSpec = z.infer<typeof actionSchema>;

// ------------------------------------------------------------------ nodes and edges

const position = z.object({ x: z.number().finite(), y: z.number().finite() });

export const approvalSchema = z.object({
  approver: personRef,
  question: shortText(500).min(1),
  /** Hours before the Timeout path is taken (empty = wait up to 30 days). */
  timeoutHours: z.number().int().min(1).max(MAX_WAIT_DAYS * 24).optional(),
});

export const waitSchema = z.object({
  mode: z.enum(["duration", "condition"]),
  amount: z.number().int().min(1).max(MAX_WAIT_DAYS * 24 * 60).optional(),
  unit: z.enum(["minutes", "hours", "days"]).optional(),
  /** condition: wait until the ticket matches these conditions. */
  conditions: conditionGroupSchema.optional(),
  timeoutHours: z.number().int().min(1).max(MAX_WAIT_DAYS * 24).optional(),
});

export const nodeSchema = z.discriminatedUnion("type", [
  z.object({ id, type: z.literal("trigger"), position, label: shortText(80).optional(), trigger: triggerSchema }),
  z.object({ id, type: z.literal("condition"), position, label: shortText(80).optional(), conditions: conditionGroupSchema }),
  z.object({ id, type: z.literal("branch"), position, label: shortText(80).optional(), conditions: conditionGroupSchema }),
  z.object({ id, type: z.literal("action"), position, label: shortText(80).optional(), action: actionSchema }),
  z.object({ id, type: z.literal("approval"), position, label: shortText(80).optional(), approval: approvalSchema }),
  z.object({ id, type: z.literal("wait"), position, label: shortText(80).optional(), wait: waitSchema }),
  z.object({ id, type: z.literal("end"), position, label: shortText(80).optional() }),
]);
export type FlowNode = z.infer<typeof nodeSchema>;
export type NodeType = FlowNode["type"];

/** Which outputs each node type has (null = the single default output). */
export const HANDLES: Record<NodeType, readonly (string | null)[]> = {
  trigger: [null],
  condition: [null],
  branch: ["yes", "no"],
  action: [null],
  approval: ["approved", "rejected", "timeout"],
  wait: [null, "timeout"],
  end: [],
};

export const edgeSchema = z.object({
  id,
  source: id,
  target: id,
  sourceHandle: z.enum(["yes", "no", "approved", "rejected", "timeout"]).nullable().optional(),
});
export type FlowEdge = z.infer<typeof edgeSchema>;

export const graphSchema = z.object({
  nodes: z.array(nodeSchema).min(1).max(MAX_NODES, `A flow holds up to ${MAX_NODES} steps`),
  edges: z.array(edgeSchema).max(MAX_NODES * 3),
});
export type FlowGraph = z.infer<typeof graphSchema>;

// ------------------------------------------------------------------ checks

export type GraphProblem = { nodeId?: string; message: string };

/**
 * Structure checks before a flow is saved (the server also checks ids and permissions):
 * one trigger, every step reachable, outputs used at most once, no cycles (a flow never
 * loops inside itself), and every required setting filled.
 */
export function checkGraph(g: FlowGraph): GraphProblem[] {
  const problems: GraphProblem[] = [];
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  if (byId.size !== g.nodes.length) problems.push({ message: "Two steps have the same id" });
  const triggers = g.nodes.filter((n) => n.type === "trigger");
  if (triggers.length !== 1) problems.push({ message: triggers.length ? "A flow has exactly one trigger" : "Add a trigger to start the flow" });

  const out = new Map<string, FlowEdge[]>();
  for (const e of g.edges) {
    const s = byId.get(e.source);
    const t = byId.get(e.target);
    if (!s || !t) {
      problems.push({ message: "A line points to a step that doesn't exist" });
      continue;
    }
    if (t.type === "trigger") problems.push({ nodeId: t.id, message: "Nothing can lead into the trigger" });
    const handles = HANDLES[s.type];
    const h = e.sourceHandle ?? null;
    if (!handles.includes(h)) problems.push({ nodeId: s.id, message: `${nodeTitle(s)} has no output "${h ?? "next"}"` });
    const list = out.get(e.source) ?? [];
    if (list.some((x) => (x.sourceHandle ?? null) === h)) problems.push({ nodeId: s.id, message: `${nodeTitle(s)}: each output can lead to one step only` });
    list.push(e);
    out.set(e.source, list);
  }

  const trigger = triggers[0];
  if (trigger) {
    // Reachability and cycles (depth-first search).
    const seen = new Set<string>();
    const stack = new Set<string>();
    let cycle = false;
    const visit = (nid: string) => {
      if (stack.has(nid)) {
        cycle = true;
        return;
      }
      if (seen.has(nid)) return;
      seen.add(nid);
      stack.add(nid);
      for (const e of out.get(nid) ?? []) visit(e.target);
      stack.delete(nid);
    };
    visit(trigger.id);
    if (cycle) problems.push({ message: "The flow goes round in a circle. Steps can't lead back to an earlier step." });
    for (const n of g.nodes) if (!seen.has(n.id)) problems.push({ nodeId: n.id, message: `${nodeTitle(n)} isn't connected to the trigger` });
    if (!(out.get(trigger.id) ?? []).length) problems.push({ nodeId: trigger.id, message: "Connect the trigger to a next step" });
  }

  for (const n of g.nodes) problems.push(...checkNode(n, trigger?.type === "trigger" ? trigger.trigger.kind : undefined));
  return problems;
}

function checkNode(n: FlowNode, trigger: TriggerKind | undefined): GraphProblem[] {
  const p: GraphProblem[] = [];
  const add = (message: string) => p.push({ nodeId: n.id, message: `${nodeTitle(n)}: ${message}` });
  // Schedules with a per-ticket query and webhooks that name a ticket can have one, so only sprint triggers are strict.
  const ticketless = trigger === "sprint.started" || trigger === "sprint.completed";
  switch (n.type) {
    case "trigger": {
      const t = n.trigger;
      if (t.kind === "due.soon" && !t.before) add("pick how long before the due date");
      if (t.kind === "item.stale" && !t.days) add("pick how many days without a change");
      if (t.kind === "schedule" && !t.every) add("pick how often it runs");
      if (t.kind === "schedule" && t.every !== "hour" && !t.time) add("pick a time");
      if (t.kind === "schedule" && t.every === "week" && t.weekday === undefined) add("pick a day of the week");
      break;
    }
    case "condition":
    case "branch":
      if (!n.conditions.rules.length) add("add at least one condition");
      for (const c of n.conditions.rules) if (c.kind === "field" && needsValue(c.op) && (c.value === undefined || c.value === null || c.value === "")) add("a condition needs a value");
      break;
    case "action": {
      const a = n.action;
      if (ticketless && !["notify", "post_channel", "webhook", "create_item", "move_unfinished"].includes(a.kind)) add("this trigger has no ticket, so this action can't run");
      if (a.kind === "assign" && a.mode === "user" && !a.userId) add("pick a person");
      if (a.kind === "assign" && a.mode === "round_robin" && !(a.userIds?.length)) add("pick the people to take turns");
      if (a.kind === "set_due_date" && a.mode === "date" && !a.date) add("pick a date");
      if (a.kind === "set_due_date" && a.mode === "in_days" && a.days === undefined) add("pick a number of days");
      if (a.kind === "move_sprint" && a.mode === "sprint" && !a.sprintId) add("pick a sprint");
      if (a.kind === "move_unfinished" && trigger !== "sprint.completed") add("works only with the Sprint completed trigger");
      break;
    }
    case "wait":
      if (n.wait.mode === "duration" && (!n.wait.amount || !n.wait.unit)) add("pick how long to wait");
      if (n.wait.mode === "duration" && n.wait.amount && n.wait.unit && waitMinutes(n.wait.amount, n.wait.unit) > MAX_WAIT_DAYS * 24 * 60) add(`wait at most ${MAX_WAIT_DAYS} days`);
      if (n.wait.mode === "condition" && !n.wait.conditions?.rules.length) add("add what to wait for");
      if (n.wait.mode === "condition" && ticketless) add("this trigger has no ticket to wait on");
      break;
    case "approval":
      if (ticketless && n.approval.approver.kind !== "user") add("pick a person: this trigger has no ticket");
      break;
  }
  return p;
}

export function needsValue(op: ConditionOp): boolean {
  return op !== "is_empty" && op !== "is_not_empty";
}

export function waitMinutes(amount: number, unit: "minutes" | "hours" | "days"): number {
  return unit === "minutes" ? amount : unit === "hours" ? amount * 60 : amount * 24 * 60;
}

export function triggerLabel(kind: string): string {
  return TRIGGERS.find((t) => t.kind === kind)?.label ?? kind;
}

export function actionLabel(kind: string): string {
  return ACTIONS.find((a) => a.kind === kind)?.label ?? kind;
}

/** A short name for a step, for messages and the run log. */
export function nodeTitle(n: FlowNode): string {
  if (n.label) return n.label;
  switch (n.type) {
    case "trigger":
      return triggerLabel(n.trigger.kind);
    case "condition":
      return "Condition";
    case "branch":
      return "If / else";
    case "action":
      return actionLabel(n.action.kind);
    case "approval":
      return "Ask for approval";
    case "wait":
      return "Wait";
    case "end":
      return "End";
  }
}

export function triggerOf(g: FlowGraph): TriggerSpec | null {
  const t = g.nodes.find((n) => n.type === "trigger");
  return t && t.type === "trigger" ? t.trigger : null;
}

/** The step an output leads to, or null. */
export function nextNode(g: FlowGraph, from: string, handle: string | null = null): FlowNode | null {
  const e = g.edges.find((x) => x.source === from && (x.sourceHandle ?? null) === handle);
  return e ? (g.nodes.find((n) => n.id === e.target) ?? null) : null;
}

/** A new step id that isn't used yet. */
export function newNodeId(g: Pick<FlowGraph, "nodes">, type: NodeType): string {
  let i = g.nodes.length + 1;
  while (g.nodes.some((n) => n.id === `${type}_${i}`)) i++;
  return `${type}_${i}`;
}

/** Lay nodes out top to bottom when a flow comes without positions (AI-made flows). */
/**
 * Lays the flow out as a tree from the trigger: each step sits centred above the steps it
 * leads to, branches side by side in the order of their exits (Yes before No). Steps that
 * nothing reaches go in a row underneath.
 */
export const LAYOUT = { width: 220, gapX: 56, rowHeight: 150 } as const;
/** The id the canvas gives the "+" slot of a named exit (like Timed out) that leads nowhere yet. */
export const ghostId = (nodeId: string, handle: string) => `ghost:${nodeId}:${handle}`;
const GHOST_SPAN = 0.6;

/**
 * A tidy top-down tree: each step centred over the steps it leads to, in exit order. Named
 * exits that lead nowhere yet (like Timed out) keep a narrower slot of their own, so the
 * canvas can show their "+" on a line like the others. Returns every position, slots included.
 */
export function layoutPositions(g: FlowGraph): Map<string, { x: number; y: number }> | null {
  const trigger = g.nodes.find((n) => n.type === "trigger");
  if (!trigger) return null;
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const children = new Map<string, string[]>();
  const seen = new Set<string>([trigger.id]);
  const queue = [trigger.id];
  // Breadth first, so a step reached by two paths belongs to the shallower one.
  while (queue.length) {
    const id = queue.shift()!;
    const node = byId.get(id);
    if (!node) continue;
    const kids: string[] = [];
    for (const h of HANDLES[node.type]) {
      const outs = g.edges.filter((e) => e.source === id && (e.sourceHandle ?? null) === h && byId.has(e.target));
      if (!outs.length && h) kids.push(ghostId(id, h));
      for (const e of outs) {
        if (seen.has(e.target)) continue;
        seen.add(e.target);
        kids.push(e.target);
        queue.push(e.target);
      }
    }
    children.set(id, kids);
  }
  const unit = LAYOUT.width + LAYOUT.gapX;
  const span = new Map<string, number>();
  const measure = (id: string): number => {
    if (id.startsWith("ghost:")) {
      span.set(id, GHOST_SPAN);
      return GHOST_SPAN;
    }
    const kids = children.get(id) ?? [];
    const w = kids.length ? Math.max(1, kids.reduce((n, k) => n + measure(k), 0)) : 1;
    span.set(id, w);
    return w;
  };
  measure(trigger.id);
  const pos = new Map<string, { x: number; y: number }>();
  let maxDepth = 0;
  const place = (id: string, left: number, depth: number) => {
    maxDepth = Math.max(maxDepth, depth);
    const w = span.get(id) ?? 1;
    pos.set(id, { x: Math.round(left + (w * unit - unit) / 2), y: depth * LAYOUT.rowHeight });
    const kids = children.get(id) ?? [];
    const total = kids.reduce((n, k) => n + (span.get(k) ?? 1), 0);
    let x = left + ((w - total) * unit) / 2;
    for (const k of kids) {
      place(k, x, depth + 1);
      x += (span.get(k) ?? 1) * unit;
    }
  };
  place(trigger.id, 0, 0);
  // Centre the tree on the trigger's column, and put loose steps in a row below.
  const shift = pos.get(trigger.id)!.x;
  let loose = 0;
  const out = new Map<string, { x: number; y: number }>();
  for (const [id, p] of pos) out.set(id, { x: p.x - shift, y: p.y });
  for (const n of g.nodes) if (!out.has(n.id)) out.set(n.id, { x: loose++ * unit - shift, y: (maxDepth + 1) * LAYOUT.rowHeight });
  return out;
}

export function autoLayout(g: FlowGraph): FlowGraph {
  const pos = layoutPositions(g);
  if (!pos) return g;
  return { ...g, nodes: g.nodes.map((n) => ({ ...n, position: pos.get(n.id) ?? n.position }) as FlowNode) };
}

/** A flow the canvas starts with: one trigger. */
export function emptyGraph(kind: TriggerKind = "item.created"): FlowGraph {
  return { nodes: [{ id: "trigger_1", type: "trigger", position: { x: 0, y: 0 }, trigger: { kind } }], edges: [] };
}

/** Ids of statuses, labels, people, sprints and so on a flow refers to, for the server's project check. */
export function referencedIds(g: FlowGraph) {
  const statuses = new Set<string>();
  const labels = new Set<string>();
  const people = new Set<string>();
  const sprints = new Set<string>();
  const types = new Set<string>();
  const channels = new Set<string>();
  const fields = new Set<string>();
  const forms = new Set<string>();
  const addPerson = (p?: PersonRef) => p?.kind === "user" && people.add(p.userId);
  const addConds = (c?: ConditionGroup) => {
    for (const r of c?.rules ?? []) {
      if (r.kind === "field" || r.kind === "changed") {
        if (r.field.startsWith("custom:")) fields.add(r.field.slice(7));
        const vals = r.kind === "field" ? [r.value] : [r.from, r.to];
        for (const v of vals.flat()) {
          if (typeof v !== "string" || !/^[0-9a-f-]{36}$/.test(v)) continue;
          if (r.field === "status") statuses.add(v);
          else if (r.field === "labels") labels.add(v);
          else if (r.field === "assignee" || r.field === "reporter") people.add(v);
          else if (r.field === "sprint") sprints.add(v);
          else if (r.field === "type") types.add(v);
        }
      }
      if (r.kind === "actor") for (const u of r.userIds ?? []) people.add(u);
    }
  };
  for (const n of g.nodes) {
    if (n.type === "trigger") {
      n.trigger.toStatusIds?.forEach((x) => statuses.add(x));
      n.trigger.statusIds?.forEach((x) => statuses.add(x));
      n.trigger.assigneeIds?.forEach((x) => people.add(x));
      n.trigger.fields?.forEach((f) => f.startsWith("custom:") && fields.add(f.slice(7)));
      if (n.trigger.formId) forms.add(n.trigger.formId);
    }
    if (n.type === "condition" || n.type === "branch") addConds(n.conditions);
    if (n.type === "wait") addConds(n.wait.conditions);
    if (n.type === "approval") addPerson(n.approval.approver);
    if (n.type === "action") {
      const a = n.action;
      if (a.kind === "set_status") statuses.add(a.statusId);
      if (a.kind === "assign") {
        if (a.userId) people.add(a.userId);
        a.userIds?.forEach((u) => people.add(u));
      }
      if (a.kind === "add_labels" || a.kind === "remove_labels") a.labelIds.forEach((x) => labels.add(x));
      if (a.kind === "set_field" && a.field.startsWith("custom:")) fields.add(a.field.slice(7));
      if (a.kind === "set_field" && a.field === "type" && typeof a.value === "string") types.add(a.value);
      if (a.kind === "create_item") {
        if (a.typeId) types.add(a.typeId);
        if (a.statusId) statuses.add(a.statusId);
        addPerson(a.assignee);
      }
      if (a.kind === "move_sprint" && a.sprintId) sprints.add(a.sprintId);
      if (a.kind === "add_watchers" || a.kind === "notify") a.people.forEach(addPerson);
      if (a.kind === "post_channel") channels.add(a.channelId);
    }
  }
  const arr = (s: Set<string>) => [...s];
  return { statuses: arr(statuses), labels: arr(labels), people: arr(people), sprints: arr(sprints), types: arr(types), channels: arr(channels), fields: arr(fields), forms: arr(forms) };
}

/** Smart values a text can use, for the editor's help list. */
export const SMART_VALUES = [
  { value: "{{ticket.key}}", label: "Ticket key", hint: "Ticket key, like WL-12" },
  { value: "{{ticket.title}}", label: "Ticket title", hint: "Ticket title" },
  { value: "{{ticket.url}}", label: "Ticket link", hint: "Link to the ticket" },
  { value: "{{ticket.status}}", label: "Status", hint: "Status name" },
  { value: "{{ticket.priority}}", label: "Priority", hint: "Priority" },
  { value: "{{ticket.assignee}}", label: "Assignee", hint: "Assignee's name" },
  { value: "{{ticket.reporter}}", label: "Reporter", hint: "Reporter's name" },
  { value: "{{ticket.due}}", label: "Due date", hint: "Due date" },
  { value: "{{project.key}}", label: "Project key", hint: "Project key" },
  { value: "{{project.name}}", label: "Project name", hint: "Project name" },
  { value: "{{trigger.user}}", label: "Changed by", hint: "Who made the change that started the flow" },
  { value: "{{comment.text}}", label: "Comment", hint: "The new comment (New comment trigger)" },
  { value: "{{sprint.name}}", label: "Sprint", hint: "The sprint (sprint triggers)" },
  { value: "{{approval.note}}", label: "Approval note", hint: "The approver's note" },
  { value: "{{approval.by}}", label: "Approved by", hint: "Who approved or rejected" },
  { value: "{{webhook.body}}", label: "Webhook body", hint: "The incoming webhook's JSON" },
  { value: "{{now}}", label: "Today", hint: "Today's date" },
  { value: "{{now+7d}}", label: "Today + 7 days", hint: "A date 7 days from today (any number, + or -)" },
  { value: "{{flow.name}}", label: "Flow name", hint: "This flow's name" },
] as const;

/** Flow as the API and the AI connection send it. */
export const flowInputSchema = z.object({
  name: z.string().trim().min(1, "Give the flow a name").max(120),
  description: z.string().trim().max(2000).optional(),
  graph: graphSchema,
});
export type FlowInput = z.infer<typeof flowInputSchema>;

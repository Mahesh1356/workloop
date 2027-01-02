import { HANDLES, autoLayout, newNodeId, type ActionSpec, type FlowEdge, type FlowGraph, type FlowNode, type TriggerSpec } from "./graph";

/**
 * Built-in flow templates (the gallery). A team picks one; it's copied into their
 * project as a new flow that starts switched off, they adjust it on the canvas,
 * dry run it and turn it on. The copy doesn't change when a template changes.
 *
 * Templates are built for one project: `build` gets the project's statuses, types,
 * lead and the labels the template asked for (created if missing).
 */

export type TemplateProject = {
  statuses: { id: string; name: string; category: "todo" | "in_progress" | "done" }[];
  types: { id: string; name: string }[];
  leadId: string | null;
  labels: Record<string, string>;
};

export type TemplateDef = {
  key: string;
  name: string;
  description: string;
  category: "Reminders" | "Tickets" | "Code" | "Planning" | "Approvals" | "Forms";
  /** Label names the template needs in the project (created if missing). */
  labels?: string[];
  build: (p: TemplateProject) => FlowGraph;
};

const firstIn = (p: TemplateProject, cat: "todo" | "in_progress" | "done") => p.statuses.find((s) => s.category === cat)?.id ?? null;

type Step = FlowNode extends infer N ? (N extends FlowNode ? Omit<N, "position" | "id"> : never) : never;

/** Chain steps top to bottom: trigger, then each step in order. */
function chain(trigger: TriggerSpec, steps: Step[]): FlowGraph {
  const nodes: FlowNode[] = [{ id: "trigger_1", type: "trigger", position: { x: 0, y: 0 }, trigger }];
  const edges: FlowEdge[] = [];
  steps.forEach((s, i) => {
    const id = `${s.type}_${i + 2}`;
    nodes.push({ ...(s as FlowNode), id, position: { x: 0, y: (i + 1) * 160 } });
    edges.push({ id: `e${i + 1}`, source: nodes[i].id, target: id, sourceHandle: null });
  });
  return { nodes, edges };
}
const act = (action: ActionSpec, label?: string) => ({ type: "action" as const, action, ...(label ? { label } : {}) });

export const TEMPLATES: TemplateDef[] = [
  {
    key: "due_reminder",
    name: "Due date reminder",
    description: "Tells the assignee a day before a ticket is due. People can also turn on their own reminders in Settings › Notifications.",
    category: "Reminders",
    build: () =>
      chain({ kind: "due.soon", before: { amount: 1, unit: "days" } }, [
        act({ kind: "notify", people: [{ kind: "assignee" }], message: "{{ticket.key}} {{ticket.title}} is due {{ticket.due}}." }),
      ]),
  },
  {
    key: "pr_merged_done",
    name: "Pull request merged → Done",
    description: "When a linked pull request is merged, the ticket moves to Done.",
    category: "Code",
    build: (p) => {
      const done = firstIn(p, "done");
      return chain({ kind: "pr.activity", prState: "merged" }, done ? [act({ kind: "set_status", statusId: done })] : []);
    },
  },
  {
    key: "subtasks_done_parent",
    name: "All sub-tasks done → parent Done",
    description: "When the last open sub-task is done, the parent ticket moves to Done too.",
    category: "Tickets",
    build: (p) => {
      const done = firstIn(p, "done");
      return chain({ kind: "subtasks.done" }, done ? [act({ kind: "set_status", statusId: done })] : []);
    },
  },
  {
    key: "stale_nudge",
    name: "Stuck in progress → nudge",
    description: "A ticket that hasn't changed for 5 days while in progress gets the label \"stale\", and its assignee hears about it.",
    category: "Reminders",
    labels: ["stale"],
    build: (p) =>
      chain(
        { kind: "item.stale", days: 5, statusIds: p.statuses.filter((s) => s.category === "in_progress").map((s) => s.id) },
        [
          act({ kind: "add_labels", labelIds: [p.labels.stale] }),
          act({ kind: "notify", people: [{ kind: "assignee" }], message: "{{ticket.key}} hasn't changed for 5 days. Is it stuck?" }),
        ],
      ),
  },
  {
    key: "urgent_bug",
    name: "Urgent bug → project lead",
    description: "A new bug with Urgent priority is assigned to the project lead, who is told at once. Add a \"Post to a chat channel\" step to send it to Slack or Teams too.",
    category: "Tickets",
    build: (p) => {
      const bug = p.types.find((t) => /bug/i.test(t.name));
      return chain({ kind: "item.created" }, [
        {
          type: "condition",
          conditions: {
            match: "all",
            rules: [
              { kind: "field", field: "priority", op: "is", value: "urgent" },
              ...(bug ? [{ kind: "field" as const, field: "type", op: "is" as const, value: bug.id }] : []),
            ],
          },
        },
        act({ kind: "assign", mode: "lead" }),
        act({ kind: "notify", people: [{ kind: "lead" }], message: "Urgent: {{ticket.key}} {{ticket.title}}", email: true }),
      ]);
    },
  },
  {
    key: "monday_unassigned",
    name: "Monday: unassigned work due this week",
    description: "Every Monday at 9:00 the project lead gets the list of open, unassigned tickets due this week.",
    category: "Planning",
    build: () =>
      chain(
        { kind: "schedule", every: "week", weekday: 1, time: "09:00", wql: "assignee is empty and statusCategory != Done and due <= endOfWeek()" },
        [act({ kind: "notify", people: [{ kind: "lead" }], message: "{{schedule.count}} unassigned tickets are due this week:\n{{schedule.list}}" })],
      ),
  },
  {
    key: "form_labels",
    name: "Form → ticket with a label",
    description: "Tickets made from a form get the label \"from form\", so they're easy to find and sort.",
    category: "Forms",
    labels: ["from form"],
    build: (p) => chain({ kind: "form.submitted" }, [act({ kind: "add_labels", labelIds: [p.labels["from form"]] })]),
  },
  {
    key: "sprint_close_move",
    name: "Sprint completed → move unfinished tickets",
    description: "When a sprint is completed, its unfinished tickets move to the next planned sprint (or the backlog).",
    category: "Planning",
    build: () => chain({ kind: "sprint.completed" }, [act({ kind: "move_unfinished" })]),
  },
  {
    key: "approval_before_done",
    name: "Approval before Done",
    description: "When a ticket moves to Done, the project lead is asked to approve it. If they reject it, it goes back to In progress with their note.",
    category: "Approvals",
    build: (p) => {
      const back = firstIn(p, "in_progress") ?? firstIn(p, "todo");
      const nodes: FlowNode[] = [
        { id: "trigger_1", type: "trigger", position: { x: 0, y: 0 }, trigger: { kind: "status.changed", toCategory: "done" } },
        {
          id: "condition_2",
          type: "condition",
          position: { x: 0, y: 160 },
          label: "Changed by a person",
          conditions: { match: "all", rules: [{ kind: "actor", is: "automation", not: true }] },
        },
        { id: "approval_3", type: "approval", position: { x: 0, y: 320 }, approval: { approver: { kind: "lead" }, question: "{{ticket.key}} was moved to Done. Approve?", timeoutHours: 72 } },
        { id: "action_4", type: "action", position: { x: -300, y: 500 }, action: { kind: "comment", text: "Approved by {{approval.by}}. {{approval.note}}" } },
        ...(back ? [{ id: "action_5", type: "action" as const, position: { x: 0, y: 500 }, action: { kind: "set_status" as const, statusId: back } }] : []),
        { id: "action_6", type: "action", position: { x: 0, y: 660 }, action: { kind: "comment", text: "Sent back by {{approval.by}}: {{approval.note}}" } },
      ];
      const edges: FlowEdge[] = [
        { id: "e1", source: "trigger_1", target: "condition_2", sourceHandle: null },
        { id: "e2", source: "condition_2", target: "approval_3", sourceHandle: null },
        { id: "e3", source: "approval_3", target: "action_4", sourceHandle: "approved" },
        ...(back
          ? [
              { id: "e4", source: "approval_3", target: "action_5", sourceHandle: "rejected" as const },
              { id: "e5", source: "action_5", target: "action_6", sourceHandle: null },
            ]
          : [{ id: "e4", source: "approval_3", target: "action_6", sourceHandle: "rejected" as const }]),
      ];
      return { nodes, edges };
    },
  },
];

export function findTemplate(key: string): TemplateDef | undefined {
  return TEMPLATES.find((t) => t.key === key);
}

/** A stand-in project, to show what a template does before it's copied anywhere. */
const SAMPLE_PROJECT: TemplateProject = {
  statuses: [
    { id: "sample_todo", name: "To do", category: "todo" },
    { id: "sample_progress", name: "In progress", category: "in_progress" },
    { id: "sample_done", name: "Done", category: "done" },
  ],
  types: [{ id: "sample_bug", name: "Bug" }],
  leadId: null,
  labels: new Proxy({}, { get: (_t, name) => `sample_label_${String(name)}` }) as Record<string, string>,
};

/** What a flow starts on and its step types in order, for a preview of it (the gallery, the flow list). */
export function outlineOf(graph: FlowGraph | null | undefined): { trigger: string | null; chain: FlowNode["type"][] } {
  const nodes = graph?.nodes ?? [];
  const trig = nodes.find((n) => n.type === "trigger") as Extract<FlowNode, { type: "trigger" }> | undefined;
  return { trigger: trig?.trigger.kind ?? null, chain: nodes.map((n) => n.type) };
}

/** A built-in template's outline, built against a stand-in project. */
export function templateOutline(t: TemplateDef): { trigger: string | null; chain: FlowNode["type"][] } {
  return outlineOf(t.build(SAMPLE_PROJECT));
}

/** A template's step types from the gallery API; a missing or odd value (an older server, an old saved template) gives none. */
export function stepTypes(chain: unknown): FlowNode["type"][] {
  const known = new Set<string>(["trigger", "condition", "branch", "action", "approval", "wait", "end"]);
  return Array.isArray(chain) ? chain.filter((c): c is FlowNode["type"] => typeof c === "string" && known.has(c)) : [];
}

/**
 * Add a template's steps to the end of an existing flow: its trigger is dropped, and the step after
 * that trigger hangs off the last free exit of the flow (the trigger itself when the flow is empty).
 * Step ids are renamed so nothing clashes. Returns null when the flow has no free exit to hang them on.
 */
export function appendTemplate(g: FlowGraph, t: FlowGraph): FlowGraph | null {
  const trigger = g.nodes.find((n) => n.type === "trigger");
  const tTrigger = t.nodes.find((n) => n.type === "trigger");
  if (!trigger || !tTrigger) return null;
  const firstEdge = t.edges.find((e) => e.source === tTrigger.id);
  if (!firstEdge) return g;

  // Walk the flow from the trigger; the last step reached that still has a free exit takes the template.
  const order: string[] = [];
  const seen = new Set([trigger.id]);
  const queue = [trigger.id];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const e of g.edges) if (e.source === id && !seen.has(e.target)) { seen.add(e.target); queue.push(e.target); }
  }
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  let hook: { id: string; handle: string | null } | null = null;
  for (const id of [...order].reverse()) {
    const n = byId.get(id);
    if (!n || n.type === "end") continue;
    const free = HANDLES[n.type].find((h) => !g.edges.some((e) => e.source === id && (e.sourceHandle ?? null) === h));
    if (free !== undefined) { hook = { id, handle: free }; break; }
  }
  if (!hook) return null;

  const rename = new Map<string, string>();
  const nodes: FlowNode[] = [...g.nodes];
  for (const n of t.nodes) {
    if (n.id === tTrigger.id) continue;
    const id = newNodeId({ nodes }, n.type);
    rename.set(n.id, id);
    nodes.push({ ...n, id } as FlowNode);
  }
  const edges = [...g.edges];
  const addEdge = (source: string, handle: string | null, target: string) => {
    edges.push({ id: `e_${source}_${handle ?? "n"}_${target}`.slice(0, 40), source, target, sourceHandle: handle } as FlowEdge);
  };
  addEdge(hook.id, hook.handle, rename.get(firstEdge.target)!);
  for (const e of t.edges) {
    if (e.source === tTrigger.id) continue;
    const s = rename.get(e.source), d = rename.get(e.target);
    if (s && d) addEdge(s, e.sourceHandle ?? null, d);
  }
  return autoLayout({ nodes, edges });
}

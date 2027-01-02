import { describe, expect, it } from "vitest";
import {
  HANDLES, LAYOUT, SMART_VALUES, TRIGGERS, autoLayout, checkGraph, emptyGraph, graphSchema, layoutPositions, nextNode, triggerLabel, waitMinutes,
  type FlowGraph,
} from "@/lib/shared/automations/graph";
import { TEMPLATES, appendTemplate, findTemplate, outlineOf, stepTypes, templateOutline } from "@/lib/shared/automations/templates";
import { HISTORY_LIMIT, historyKey, newHistory, recordChange, redoStep, undoStep } from "@/components/automations/history";
import { plainWords } from "@/components/automations/describe";
import { addDays, dayIn, renderSmart } from "@/lib/server/automations/context";
import { scheduleSlot } from "@/lib/server/automations/tick";
import { notificationHeadline, notificationVerb } from "@/lib/shared/notification-prefs";
import { flowActor, fromFlow, noticeActor } from "@/components/items/notifications";

const trig = { id: "trigger_1", type: "trigger" as const, position: { x: 0, y: 0 }, trigger: { kind: "item.created" as const } };
const act = (id: string) => ({ id, type: "action" as const, position: { x: 0, y: 0 }, action: { kind: "comment" as const, text: "hi" } });

describe("flow graphs", () => {
  it("accepts a simple chain and finds the next step", () => {
    const g: FlowGraph = { nodes: [trig, act("a"), act("b")], edges: [{ id: "e1", source: "trigger_1", target: "a" }, { id: "e2", source: "a", target: "b" }] };
    expect(graphSchema.safeParse(g).success).toBe(true);
    expect(checkGraph(g)).toEqual([]);
    expect(nextNode(g, "trigger_1")?.id).toBe("a");
    expect(nextNode(g, "b")).toBeNull();
  });

  it("finds problems: a cycle, a step nothing leads to, two triggers", () => {
    const cycle: FlowGraph = { nodes: [trig, act("a"), act("b")], edges: [{ id: "e1", source: "trigger_1", target: "a" }, { id: "e2", source: "a", target: "b" }, { id: "e3", source: "b", target: "a" }] };
    expect(checkGraph(cycle).length).toBeGreaterThan(0);
    const orphan: FlowGraph = { nodes: [trig, act("a"), act("lonely")], edges: [{ id: "e1", source: "trigger_1", target: "a" }] };
    expect(checkGraph(orphan).length).toBeGreaterThan(0);
    const two: FlowGraph = { nodes: [trig, { ...trig, id: "trigger_2" }, act("a")], edges: [{ id: "e1", source: "trigger_1", target: "a" }] };
    expect(checkGraph(two).length).toBeGreaterThan(0);
  });

  it("lays steps out top to bottom with no two on the same spot", () => {
    const g: FlowGraph = {
      nodes: [trig, { id: "br", type: "branch", position: { x: 0, y: 0 }, conditions: { match: "all", rules: [] } }, act("y"), act("n"), act("after")],
      edges: [{ id: "e1", source: "trigger_1", target: "br" }, { id: "e2", source: "br", target: "y", sourceHandle: "yes" }, { id: "e3", source: "br", target: "n", sourceHandle: "no" }, { id: "e4", source: "n", target: "after" }],
    };
    const pos = layoutPositions(g)!;
    const spots = [...pos.values()].map((p) => `${p.x},${p.y}`);
    expect(new Set(spots).size).toBe(spots.length);
    expect(pos.get("br")!.y).toBeGreaterThan(pos.get("trigger_1")!.y);
    expect(pos.get("y")!.x).not.toBe(pos.get("n")!.x);
    expect(pos.get("after")!.y).toBeGreaterThanOrEqual(pos.get("n")!.y + LAYOUT.rowHeight);
    expect(autoLayout(g).nodes.find((n) => n.id === "after")!.position).toEqual(pos.get("after"));
  });

  it("has words for every trigger, the branch exits and smart values", () => {
    for (const t of TRIGGERS) expect(triggerLabel(t.kind ?? t), String(t.kind ?? t)).not.toBe("");
    expect(HANDLES.branch).toEqual(["yes", "no"]);
    expect(HANDLES.approval).toEqual(["approved", "rejected", "timeout"]);
    for (const v of SMART_VALUES) expect((v as { label?: string }).label, v.value).toBeTruthy();
    expect(waitMinutes(2, "days")).toBe(2880);
    expect(emptyGraph().nodes).toHaveLength(1);
  });
});

describe("flow templates", () => {
  it("reads a template's steps safely when the gallery leaves them out or sends odd values", () => {
    expect(stepTypes(undefined)).toEqual([]);
    expect(stepTypes(null)).toEqual([]);
    expect(stepTypes("action")).toEqual([]);
    expect(stepTypes(["trigger", "action", 3, "nope", "approval"])).toEqual(["trigger", "action", "approval"]);
    expect(outlineOf(null)).toEqual({ trigger: null, chain: [] });
  });

  it("adds every template's steps after the last step of another template, as one valid flow", () => {
    const sample = { statuses: [{ id: "s1", name: "To do", category: "todo" as const }, { id: "s2", name: "In progress", category: "in_progress" as const }, { id: "s3", name: "Done", category: "done" as const }], types: [{ id: "t1", name: "Bug" }, { id: "t2", name: "Task" }], leadId: "u1", labels: new Proxy({}, { get: (_t, n) => `label_${String(n)}` }) as Record<string, string> };
    const base = TEMPLATES.find((t) => t.key === "urgent_bug")!.build(sample);
    for (const t of TEMPLATES) {
      const add = t.build(sample);
      const out = appendTemplate(base, add);
      if (!out) continue; // the base flow ends every path with an end step
      // A step tied to another trigger (like moving tickets when a sprint ends) is flagged for the person to fix; nothing else may break.
      expect(checkGraph(out).filter((p) => !p.message.includes("works only with")), t.key).toEqual([]);
      expect(out.nodes.filter((n) => n.type === "trigger"), t.key).toHaveLength(1);
      expect(out.nodes.length, t.key).toBe(base.nodes.length + add.nodes.length - 1);
      expect(new Set(out.nodes.map((n) => n.id)).size, t.key).toBe(out.nodes.length);
    }
  });

  it("hangs imported steps on the trigger of an empty flow, and gives up when no exit is free", () => {
    const empty = { nodes: [{ id: "trigger_1", type: "trigger", position: { x: 0, y: 0 }, trigger: { kind: "item.created" } }], edges: [] } as unknown as FlowGraph;
    const tpl = { nodes: [{ id: "trigger_1", type: "trigger", position: { x: 0, y: 0 }, trigger: { kind: "item.created" } }, { id: "end_1", type: "end", position: { x: 0, y: 100 } }], edges: [{ id: "e1", source: "trigger_1", target: "end_1", sourceHandle: null }] } as unknown as FlowGraph;
    const once = appendTemplate(empty, tpl)!;
    expect(once.edges).toHaveLength(1);
    expect(once.edges[0].source).toBe("trigger_1");
    expect(appendTemplate(once, tpl)).toBeNull();
  });

  it("every template builds a valid flow that starts with its trigger", () => {
    for (const t of TEMPLATES) {
      const o = templateOutline(t);
      expect(o.chain[0], t.key).toBe("trigger");
      expect(o.trigger, t.key).toBeTruthy();
      expect(o.chain.length, t.key).toBeGreaterThan(1);
      expect(findTemplate(t.key)?.name).toBe(t.name);
    }
    expect(new Set(TEMPLATES.map((t) => t.key)).size).toBe(TEMPLATES.length);
    expect(outlineOf(null)).toEqual({ trigger: null, chain: [] });
  });
});

describe("undo and redo", () => {
  it("steps back and forward, and a new change clears what was undone", () => {
    let h = newHistory<string>();
    h = recordChange(h, "a", 1000);
    h = recordChange(h, "b", 2000);
    const u1 = undoStep(h, "c")!;
    expect(u1.state).toBe("b");
    const u2 = undoStep(u1.history, u1.state)!;
    expect(u2.state).toBe("a");
    expect(undoStep(u2.history, u2.state)).toBeNull();
    const r1 = redoStep(u2.history, u2.state)!;
    expect(r1.state).toBe("b");
    const changed = recordChange(r1.history, r1.state, 9000);
    expect(changed.future).toEqual([]);
    expect(redoStep(changed, "x")).toBeNull();
  });

  it("counts quick edits (typing) as one step and keeps the last 100", () => {
    let h = newHistory<number>();
    h = recordChange(h, 0, 1000);
    h = recordChange(h, 1, 1200);
    h = recordChange(h, 2, 1400);
    expect(h.past).toEqual([0]);
    let big = newHistory<number>();
    for (let i = 0; i < 150; i++) big = recordChange(big, i, i * 10_000);
    expect(big.past).toHaveLength(HISTORY_LIMIT);
    expect(big.past[0]).toBe(50);
  });

  it("knows the shortcuts and ignores them while typing", () => {
    const k = (key: string, o: Partial<{ metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }> = {}) => ({ key, metaKey: false, ctrlKey: false, shiftKey: false, ...o });
    expect(historyKey(k("z", { metaKey: true }), false)).toBe("undo");
    expect(historyKey(k("Z", { ctrlKey: true, shiftKey: true }), false)).toBe("redo");
    expect(historyKey(k("y", { ctrlKey: true }), false)).toBe("redo");
    expect(historyKey(k("z", { metaKey: true }), true)).toBeNull();
    expect(historyKey(k("z"), false)).toBeNull();
  });
});

describe("smart values and schedules", () => {
  it("fills smart values, keeps unknown ones visible and counts days", () => {
    const ticket = { key: "WEB-7", title: "Fix login", project_key: "WEB", number: 7, status_name: "To do", priority: "high", assignee_name: null, reporter_name: "Maya", due_date: null, story_points: 3 } as never;
    const out = renderSmart("{{ticket.key}} {{ticket.title}} for {{ticket.assignee}}, {{ticket.due}}, {{nope}}", { ticket, project: null, ctx: {} as never, baseUrl: "https://wl.example", timeZone: "UTC" });
    expect(out).toBe("WEB-7 Fix login for nobody, no due date, {{nope}}");
    expect(renderSmart("{{ticket.url}}", { ticket, project: null, ctx: {} as never, baseUrl: "https://wl.example", timeZone: "UTC" })).toBe("https://wl.example/p/WEB/items/7");
    expect(addDays("2027-01-30", 3)).toBe("2027-02-02");
    expect(dayIn("Asia/Kolkata", new Date("2027-01-01T20:00:00Z"))).toBe("2027-01-02");
  });

  it("runs a schedule once, in the hour after its time, on the right days", () => {
    const at = (iso: string) => new Date(iso);
    const daily = { kind: "schedule", every: "day", time: "09:00" } as never;
    expect(scheduleSlot(daily, "UTC", at("2027-01-04T09:30:00Z"))).toBe("s:2027-01-04");
    expect(scheduleSlot(daily, "UTC", at("2027-01-04T08:59:00Z"))).toBeNull();
    expect(scheduleSlot(daily, "UTC", at("2027-01-04T10:00:00Z"))).toBeNull();
    const weekday = { kind: "schedule", every: "weekday", time: "09:00" } as never;
    expect(scheduleSlot(weekday, "UTC", at("2027-01-02T09:10:00Z"))).toBeNull(); // a Saturday
    const monday = { kind: "schedule", every: "week", weekday: 1, time: "09:00" } as never;
    expect(scheduleSlot(monday, "UTC", at("2027-01-04T09:10:00Z"))).toBe("s:2027-01-04");
    expect(scheduleSlot(monday, "UTC", at("2027-01-05T09:10:00Z"))).toBeNull();
    // Time zones: 09:00 in Kolkata is 03:30 UTC.
    expect(scheduleSlot(daily, "Asia/Kolkata", at("2027-01-04T03:45:00Z"))).toBe("s:2027-01-04");
  });
});

describe("plain words", () => {
  it("turns smart values into words for the canvas", () => {
    expect(plainWords("Ask {{ticket.assignee}} about {{ticket.key}}")).not.toMatch(/\{\{/);
  });
});


describe("notices a flow sends", () => {
  it("say what happened, in one line for one run", () => {
    expect(notificationVerb("assigned", [])).toBe("assigned you");
    expect(notificationVerb("assigned", ["status"])).toBe("assigned you and changed the status of");
    expect(notificationVerb("assigned", ["title", "status"])).toBe("assigned you and changed the title and status of");
    expect(notificationVerb("automation_message")).toBe("sent you a message about");
  });
  it("are signed with the flow's name and get the flow's picture", () => {
    const n = { kind: "assigned", actor_id: null, actor_name: null, actor_label: "automation", actor_detail: "Auto assign" };
    expect(noticeActor(n)).toBe("Workloop · Auto assign");
    expect(fromFlow(n)).toBe(true);
    expect(fromFlow({ kind: "assigned", actor_id: "u1", actor_label: null })).toBe(false);
    expect(flowActor(null)).toBe("Workloop");
    expect(notificationHeadline("automation_message", "Workloop · Auto assign")).toBe("Workloop · Auto assign sent you a message");
    expect(notificationHeadline("assigned", "Workloop · Auto assign", ["status"])).toBe("Workloop · Auto assign assigned you and changed the status of");
  });
});

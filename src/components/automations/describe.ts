import { CONDITION_FIELDS, triggerLabel, type Condition, type ConditionGroup, type FlowNode, type PersonRef } from "@/lib/shared/automations/graph";

/** Names the canvas and the flow list need to describe steps in plain words. */
export type Lookup = {
  status: (id: string) => string | undefined;
  label: (id: string) => string | undefined;
  type: (id: string) => string | undefined;
  person: (id: string) => string | undefined;
  sprint: (id: string) => string | undefined;
  field: (id: string) => string | undefined;
  channel: (id: string) => string | undefined;
};

export const emptyLookup: Lookup = { status: () => undefined, label: () => undefined, type: () => undefined, person: () => undefined, sprint: () => undefined, field: () => undefined, channel: () => undefined };

const list = (xs: (string | undefined)[], none = "any") => {
  const names = xs.map((x) => x ?? "a removed item");
  if (!names.length) return none;
  if (names.length <= 2) return names.join(" or ");
  return `${names.slice(0, 2).join(", ")} or ${names.length - 2} more`;
};

export function personText(p: PersonRef, l: Lookup): string {
  switch (p.kind) {
    case "user":
      return l.person(p.userId) ?? "a person";
    case "assignee":
      return "the assignee";
    case "reporter":
      return "the reporter";
    case "lead":
      return "the project lead";
    case "trigger_user":
      return "whoever made the change";
    case "approver":
      return "the approver";
  }
}

const FIELD_NAMES: Record<string, string> = Object.fromEntries(CONDITION_FIELDS.map((f) => [f.value, f.label.toLowerCase()]));
const fieldName = (f: string, l: Lookup) => (f.startsWith("custom:") ? (l.field(f.slice(7)) ?? "a field") : (FIELD_NAMES[f] ?? f.replace("_", " ")));
const OP_WORDS: Record<string, string> = {
  is: "is", is_not: "isn't", in: "is", not_in: "isn't", is_empty: "is empty", is_not_empty: "isn't empty", contains: "contains",
  not_contains: "doesn't contain", gt: "is more than", lt: "is less than", before_days: "is before today +", after_days: "is after today +",
};

function valueText(field: string, v: unknown, l: Lookup): string {
  const one = (x: unknown) => {
    const s = String(x);
    if (field === "status") return l.status(s) ?? s;
    if (field === "labels") return l.label(s) ?? s;
    if (field === "type") return l.type(s) ?? s;
    if (field === "assignee" || field === "reporter") return l.person(s) ?? s;
    if (field === "sprint") return l.sprint(s) ?? s;
    if (field === "category") return s === "todo" ? "To do" : s === "in_progress" ? "In progress" : s === "done" ? "Done" : s;
    return s;
  };
  if (Array.isArray(v)) return list(v.map(one), "nothing");
  if (v === null || v === undefined || v === "") return "empty";
  return one(v);
}

export function conditionText(c: Condition, l: Lookup): string {
  switch (c.kind) {
    case "field": {
      const op = OP_WORDS[c.op] ?? c.op;
      return c.op === "is_empty" || c.op === "is_not_empty" ? `${cap(fieldName(c.field, l))} ${op}` : `${cap(fieldName(c.field, l))} ${op} ${valueText(c.field, c.value, l)}`;
    }
    case "changed":
      return `${cap(fieldName(c.field, l))} changed${c.from ? ` from ${valueText(c.field, c.from, l)}` : ""}${c.to ? ` to ${valueText(c.field, c.to, l)}` : ""}`;
    case "actor": {
      const who = c.userIds?.length ? list(c.userIds.map(l.person)) : c.is === "automation" ? "a flow" : c.is === "ai" ? "an AI app" : c.is ? c.is : "anyone";
      return `${c.not ? "Not changed" : "Changed"} by ${who}`;
    }
    case "wql":
      return `Matches ${c.query}`;
  }
}

export function groupText(g: ConditionGroup, l: Lookup): string {
  if (!g.rules.length) return "No conditions yet";
  return g.rules.map((r) => conditionText(r, l)).join(g.match === "any" ? " or " : " and ");
}

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** One line under a step's title on the canvas. */
/** Smart values like {{ticket.key}} read as plain words on the canvas; the raw text stays in the step's settings. */
const SMART_WORDS: Record<string, string> = {
  "ticket.key": "the ticket",
  "ticket.title": "the ticket's title",
  "ticket.url": "the ticket link",
  "ticket.status": "its status",
  "ticket.assignee": "the assignee",
  "approval.by": "the approver",
  "approval.note": "their note",
  "actor.name": "the person",
  "project.name": "the project",
};
export function plainWords(text: string): string {
  return text
    .replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, key: string) => SMART_WORDS[key] ?? key.split(".").pop()!.replace(/_/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

export function nodeSummary(n: FlowNode, l: Lookup): string {
  switch (n.type) {
    case "trigger": {
      const t = n.trigger;
      switch (t.kind) {
        case "item.updated":
          return t.fields?.length ? `When ${list(t.fields.map((f) => fieldName(f, l)))} changes` : "When any field changes";
        case "status.changed":
          return t.toStatusIds?.length ? `Moves to ${list(t.toStatusIds.map(l.status))}` : t.toCategory ? `Moves to ${valueText("category", t.toCategory, l)}` : "Moves to any status";
        case "item.assigned":
          return t.assigneeIds?.length ? `Assigned to ${list(t.assigneeIds.map(l.person))}` : "Assigned to anyone";
        case "due.soon":
          return t.before ? `${t.before.amount} ${t.before.unit} before the due date` : "Pick when";
        case "item.stale":
          return t.days ? `No change for ${t.days} days${t.statusIds?.length ? ` in ${list(t.statusIds.map(l.status))}` : ""}` : "Pick how many days";
        case "schedule": {
          const when = t.every === "hour" ? "Every hour" : t.every === "day" ? `Every day at ${t.time ?? "?"}` : t.every === "weekday" ? `Weekdays at ${t.time ?? "?"}` : t.every === "week" ? `Every ${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][t.weekday ?? 1]} at ${t.time ?? "?"}` : "Pick how often";
          return t.wql ? `${when}, for tickets matching a query` : when;
        }
        case "pr.activity":
          return t.prState && t.prState !== "any" ? `Pull request ${t.prState}` : "Any pull request activity";
        case "form.submitted":
          return t.formId ? "From one form" : "From any form";
        case "webhook":
          return "Another app calls this flow's address";
        default:
          return triggerLabel(t.kind);
      }
    }
    case "condition":
      return groupText(n.conditions, l);
    case "branch":
      return `If ${groupText(n.conditions, l)}`;
    case "approval":
      return `Ask ${personText(n.approval.approver, l)} to approve`;
    case "wait":
      return n.wait.mode === "duration" ? `Wait ${n.wait.amount ?? "?"} ${n.wait.unit ?? ""}` : `Until ${groupText(n.wait.conditions ?? { match: "all", rules: [] }, l)}`;
    case "end":
      return "The flow stops";
    case "action": {
      const a = n.action;
      switch (a.kind) {
        case "set_status":
          return `Move to ${l.status(a.statusId) ?? "a removed status"}`;
        case "assign":
          return a.mode === "user" ? `Assign to ${a.userId ? (l.person(a.userId) ?? "a person") : "?"}` : a.mode === "unassign" ? "Unassign" : a.mode === "round_robin" ? `Take turns: ${list((a.userIds ?? []).map(l.person), "nobody yet")}` : a.mode === "lead" ? "Assign to the project lead" : a.mode === "reporter" ? "Assign to the reporter" : "Assign to whoever made the change";
        case "set_priority":
          return `Priority ${a.priority}`;
        case "set_due_date":
          return a.mode === "clear" ? "Remove the due date" : a.mode === "date" ? `Due ${a.date ?? "?"}` : `Due in ${a.days ?? "?"} days`;
        case "set_field":
          return `Set ${fieldName(a.field, l)} to ${String(a.value ?? "empty")}`;
        case "add_labels":
          return `Add ${list(a.labelIds.map(l.label), "labels")}`;
        case "remove_labels":
          return `Remove ${list(a.labelIds.map(l.label), "labels")}`;
        case "comment":
          return `Comment: ${plainWords(a.text)}`;
        case "create_item":
          return `${a.asSubtask ? "Sub-task" : "Ticket"}: ${plainWords(a.title)}`;
        case "move_sprint":
          return a.mode === "backlog" ? "To the backlog" : a.mode === "active" ? "To the running sprint" : a.mode === "next" ? "To the next sprint" : `To ${a.sprintId ? (l.sprint(a.sprintId) ?? "a sprint") : "?"}`;
        case "move_unfinished":
          return "Unfinished tickets go to the next sprint";
        case "add_watchers":
          return list(a.people.map((p) => personText(p, l)), "nobody");
        case "notify":
          return `Tell ${list(a.people.map((p) => personText(p, l)), "nobody")}`;
        case "post_channel":
          return `Post in ${l.channel(a.channelId) ?? "a channel"}`;
        case "webhook":
          try {
            return `POST to ${new URL(a.url).host}`;
          } catch {
            return "Call a webhook";
          }
      }
    }
  }
}

/**
 * The fields, functions and operators WQL knows, for tickets, docs and forms. Used by the
 * server to build queries and by the editor for autocomplete and help.
 */
import type { Operator } from "./parse";

export type WqlKind = "ticket" | "doc" | "form";

/** What a field holds, which decides its operators and how values are read. */
export type FieldType =
  | "project" | "status" | "category" | "type" | "priority" | "user" | "labels" | "components" | "sprint" | "milestone"
  | "ticket" | "date" | "datetime" | "number" | "bool" | "text" | "space" | "formstate" | "access" | "form" | "key"
  /** A project custom field, written by name in quotes: "Customer" = Acme. */
  | "custom";

export type FieldDef = { name: string; aliases?: string[]; type: FieldType; hint: string; order?: boolean };

const EQ: Operator[] = ["=", "!=", "in", "not in", "is empty", "is not empty"];
const CMP: Operator[] = ["=", "!=", ">", ">=", "<", "<=", "is empty", "is not empty"];
const TEXT: Operator[] = ["~", "!~", "is empty", "is not empty"];

export const OPS_FOR: Record<FieldType, Operator[]> = {
  project: ["=", "!=", "in", "not in"],
  status: EQ, category: ["=", "!=", "in", "not in"], type: ["=", "!=", "in", "not in"], priority: [...CMP, "in", "not in"],
  user: EQ, labels: EQ, components: EQ, sprint: EQ, milestone: EQ, ticket: EQ, key: ["=", "!=", "in", "not in", ">", ">=", "<", "<="],
  date: CMP, datetime: CMP, number: CMP, bool: ["=", "!="], text: TEXT,
  space: ["=", "!=", "in", "not in"], formstate: ["=", "!="], access: ["=", "!=", "in", "not in"], form: EQ,
  custom: ["=", "!=", "in", "not in", "~", "!~", "is empty", "is not empty"],
};

export const TICKET_FIELDS: FieldDef[] = [
  { name: "project", type: "project", hint: "Project key or name", order: true },
  { name: "key", aliases: ["issue", "issuekey", "id"], type: "key", hint: "Ticket key, like WL-12", order: true },
  { name: "status", type: "status", hint: "Status name, like In review", order: true },
  { name: "statusCategory", aliases: ["category"], type: "category", hint: "To do, In progress or Done" },
  { name: "type", aliases: ["issuetype"], type: "type", hint: "Ticket type, like Bug or Task" },
  { name: "priority", type: "priority", hint: "None, Low, Medium, High, Urgent or a project's own priority name", order: true },
  { name: "assignee", type: "user", hint: "Person: name, email, me()", order: true },
  { name: "reporter", aliases: ["creator"], type: "user", hint: "Who created it", order: true },
  { name: "watcher", aliases: ["watchers"], type: "user", hint: "Someone watching the ticket" },
  { name: "labels", aliases: ["label"], type: "labels", hint: "Label name" },
  { name: "component", aliases: ["components"], type: "components", hint: "Component name" },
  { name: "sprint", type: "sprint", hint: "Sprint name, openSprints(), closedSprints(), futureSprints()" },
  { name: "milestone", aliases: ["fixVersion"], type: "milestone", hint: "Milestone name" },
  { name: "parent", aliases: ["epic"], type: "ticket", hint: "Parent ticket key" },
  { name: "form", type: "form", hint: "Form the ticket came from" },
  { name: "due", aliases: ["duedate"], type: "date", hint: "Due date: 2026-12-31, now() + 7d, -3d, endOfWeek()", order: true },
  { name: "start", aliases: ["startdate"], type: "date", hint: "Start date", order: true },
  { name: "created", aliases: ["createdDate"], type: "datetime", hint: "When it was created", order: true },
  { name: "updated", aliases: ["updatedDate"], type: "datetime", hint: "When it last changed", order: true },
  { name: "resolved", aliases: ["done", "resolutiondate"], type: "datetime", hint: "When it was done", order: true },
  { name: "points", aliases: ["storyPoints", "estimate"], type: "number", hint: "Story points", order: true },
  { name: "hours", aliases: ["estimateHours"], type: "number", hint: "Hours estimate", order: true },
  { name: "blocked", type: "bool", hint: "true or false" },
  { name: "text", type: "text", hint: "Words in the title, description or comments" },
  { name: "title", aliases: ["summary"], type: "text", hint: "Words in the title", order: true },
  { name: "description", type: "text", hint: "Words in the description" },
  { name: "comment", aliases: ["comments"], type: "text", hint: "Words in a comment" },
];

export const DOC_FIELDS: FieldDef[] = [
  { name: "space", type: "space", hint: "Space name" },
  { name: "title", type: "text", hint: "Words in the title", order: true },
  { name: "text", type: "text", hint: "Words in the title or page" },
  { name: "creator", aliases: ["createdBy", "author"], type: "user", hint: "Who created it" },
  { name: "editor", aliases: ["updatedBy", "contributor"], type: "user", hint: "Who last edited it" },
  { name: "created", type: "datetime", hint: "When it was created", order: true },
  { name: "updated", type: "datetime", hint: "When it last changed", order: true },
];

export const FORM_FIELDS: FieldDef[] = [
  { name: "title", type: "text", hint: "Words in the title", order: true },
  { name: "text", type: "text", hint: "Words in the title, description or questions" },
  { name: "state", aliases: ["status"], type: "formstate", hint: "draft or live" },
  { name: "access", type: "access", hint: "public, workspace or project" },
  { name: "creator", aliases: ["createdBy", "owner"], type: "user", hint: "Who made it" },
  { name: "created", type: "datetime", hint: "When it was made", order: true },
  { name: "updated", type: "datetime", hint: "When it last changed", order: true },
];

/** Picks what to search: tickets (the default), docs or forms. Not a ticket field, so it never clashes with "type". */
export const KIND_FIELD: FieldDef = { name: "kind", aliases: ["object"], type: "text", hint: "ticket, doc or form" };
export const KIND_VALUES: Record<string, WqlKind> = { ticket: "ticket", tickets: "ticket", issue: "ticket", doc: "doc", docs: "doc", page: "doc", pages: "doc", form: "form", forms: "form" };

export const FIELDS: Record<WqlKind, FieldDef[]> = { ticket: TICKET_FIELDS, doc: DOC_FIELDS, form: FORM_FIELDS };

export function findField(kind: WqlKind, name: string): FieldDef | undefined {
  const n = name.toLowerCase();
  return FIELDS[kind].find((f) => f.name.toLowerCase() === n || f.aliases?.some((a) => a.toLowerCase() === n));
}

export type FuncDef = { name: string; aliases?: string[]; hint: string; for: FieldType[] };

export const FUNCTIONS: FuncDef[] = [
  { name: "me", aliases: ["currentUser"], hint: "You", for: ["user"] },
  { name: "myTeams", aliases: ["membersOf"], hint: "Everyone in your teams (with a team name: that team)", for: ["user"] },
  { name: "now", hint: "Right now; add or take away time: now() - 7d", for: ["date", "datetime"] },
  { name: "startOfDay", hint: "Today 00:00", for: ["date", "datetime"] },
  { name: "endOfDay", hint: "Today 23:59", for: ["date", "datetime"] },
  { name: "startOfWeek", hint: "Monday this week", for: ["date", "datetime"] },
  { name: "endOfWeek", hint: "Sunday this week", for: ["date", "datetime"] },
  { name: "startOfMonth", hint: "First day of this month", for: ["date", "datetime"] },
  { name: "endOfMonth", hint: "Last day of this month", for: ["date", "datetime"] },
  { name: "startOfYear", hint: "1 January", for: ["date", "datetime"] },
  { name: "endOfYear", hint: "31 December", for: ["date", "datetime"] },
  { name: "openSprints", hint: "Sprints that are running", for: ["sprint"] },
  { name: "closedSprints", hint: "Finished sprints", for: ["sprint"] },
  { name: "futureSprints", hint: "Planned sprints", for: ["sprint"] },
];

export function findFunc(name: string): FuncDef | undefined {
  const n = name.toLowerCase();
  return FUNCTIONS.find((f) => f.name.toLowerCase() === n || f.aliases?.some((a) => a.toLowerCase() === n));
}

/** "did you mean …?" for a mistyped field. */
export function closest(word: string, names: string[]): string | null {
  const w = word.toLowerCase();
  let best: string | null = null;
  let bestD = Infinity;
  for (const n of names) {
    const d = distance(w, n.toLowerCase());
    if (d < bestD) { bestD = d; best = n; }
  }
  return best && bestD <= Math.max(2, Math.floor(w.length / 3)) ? best : null;
}

function distance(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return dp[b.length];
}

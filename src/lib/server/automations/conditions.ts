import "server-only";
import type { Condition, ConditionGroup } from "@/lib/shared/automations/graph";
import type { Db } from "@/lib/server/supabase";
import { applyWql, compileWql } from "@/lib/server/wql";
import { addDays, dayIn, type RunContext, type Ticket } from "./context";

/**
 * Condition checks for condition, branch and wait steps. Field checks read the ticket
 * as it is now; "changed" checks read the change that started the run; WQL checks run
 * the query limited to this one ticket.
 */

export type CondEnv = {
  svc: Db;
  ticket: Ticket | null;
  ctx: RunContext;
  /** Whose me() a WQL query means: the flow's creator. */
  ownerId: string | null;
  timeZone: string;
};

const FIELD_COL: Record<string, keyof Ticket> = {
  status: "status_id",
  category: "category",
  priority: "priority",
  type: "type_id",
  assignee: "assignee_id",
  reporter: "reporter_id",
  sprint: "sprint_id",
  title: "title",
  description: "description",
  due_date: "due_date",
  points: "story_points",
  blocked: "is_blocked",
  parent: "parent_id",
};

/** Change keys (as the database writes them) for a field name used in flows. */
const CHANGE_KEY: Record<string, string> = {
  status: "status_id",
  assignee: "assignee_id",
  sprint: "sprint_id",
  milestone: "milestone_id",
  points: "story_points",
  type: "type_id",
  parent: "parent_id",
  blocked: "is_blocked",
  hours: "estimate_hours",
  description: "description_text",
};
export const changeKey = (field: string) => CHANGE_KEY[field] ?? field;

export async function checkGroup(group: ConditionGroup, env: CondEnv): Promise<boolean> {
  if (!group.rules.length) return true;
  if (group.match === "any") {
    for (const c of group.rules) if (await checkOne(c, env)) return true;
    return false;
  }
  for (const c of group.rules) if (!(await checkOne(c, env))) return false;
  return true;
}

async function checkOne(c: Condition, env: CondEnv): Promise<boolean> {
  switch (c.kind) {
    case "field":
      return checkField(c, env);
    case "changed": {
      const changes = env.ctx.trigger?.changes ?? {};
      const ch = changes[changeKey(c.field)] as { from?: unknown; to?: unknown; added?: unknown; removed?: unknown } | undefined;
      if (!ch) return false;
      if (c.field === "labels") {
        if (c.to !== undefined && c.to !== null && ch.added !== undefined) return same(ch.added, c.to);
        if (c.from !== undefined && c.from !== null && ch.removed !== undefined) return same(ch.removed, c.from);
        return c.to === undefined && c.from === undefined;
      }
      if (c.from !== undefined && c.from !== null && c.from !== "" && !same(ch.from, c.from)) return false;
      if (c.to !== undefined && c.to !== null && c.to !== "" && !same(ch.to, c.to)) return false;
      return true;
    }
    case "actor": {
      const t = env.ctx.trigger;
      let ok = true;
      if (c.is) ok = ok && t?.actorKind === c.is;
      if (c.userIds?.length) ok = ok && !!t?.userId && c.userIds.includes(t.userId);
      return c.not ? !ok : ok;
    }
    case "wql": {
      if (!env.ticket) return false;
      const compiled = await compileWql(env.svc, c.query, { userId: env.ownerId ?? "00000000-0000-0000-0000-000000000000", timeZone: env.timeZone, projectIds: [env.ticket.project_id] });
      if (compiled.kind !== "ticket") return false;
      const q = applyWql(env.svc.from("work_item_list").select("id").eq("id", env.ticket.id), compiled, false);
      const r = await q.maybeSingle();
      if (r.error) throw r.error;
      return !!r.data;
    }
  }
}

function same(a: unknown, b: unknown): boolean {
  if (Array.isArray(b)) return b.some((x) => same(a, x));
  if (a === null || a === undefined) return b === null || b === "" || b === undefined;
  return String(a).toLowerCase() === String(b).toLowerCase();
}

function checkField(c: Extract<Condition, { kind: "field" }>, env: CondEnv): boolean {
  const t = env.ticket;
  if (!t) return false;
  let val: unknown;
  if (c.field.startsWith("custom:")) val = t.custom[c.field.slice(7)];
  else if (c.field === "labels") val = t.label_ids;
  else val = t[FIELD_COL[c.field]];

  const empty = (x: unknown) => x === null || x === undefined || x === "" || (Array.isArray(x) && x.length === 0);
  const list = (x: unknown) => (Array.isArray(x) ? x.map(String) : x === null || x === undefined || x === "" ? [] : [String(x)]);
  const want = list(c.value).map((x) => x.toLowerCase());
  const have = list(val).map((x) => x.toLowerCase());

  switch (c.op) {
    case "is_empty":
      return empty(val);
    case "is_not_empty":
      return !empty(val);
    case "is":
    case "in":
      return have.some((h) => want.includes(h)) || (want.length === 0 && have.length === 0);
    case "is_not":
    case "not_in":
      return !have.some((h) => want.includes(h));
    case "contains":
      return have.some((h) => want.some((w) => h.includes(w)));
    case "not_contains":
      return !have.some((h) => want.some((w) => h.includes(w)));
    case "gt":
      return typeof val === "number" ? val > Number(c.value) : String(val ?? "") > String(c.value ?? "");
    case "lt":
      return typeof val === "number" ? val < Number(c.value) : val !== null && val !== undefined && String(val) < String(c.value ?? "");
    case "before_days":
    case "after_days": {
      // Dates: "before_days 3" = the date is more than 3 days ago (or earlier than today + n with a negative n).
      if (typeof val !== "string") return false;
      const n = Number(c.value ?? 0);
      const edge = addDays(dayIn(env.timeZone), n);
      return c.op === "before_days" ? val < edge : val > edge;
    }
  }
}

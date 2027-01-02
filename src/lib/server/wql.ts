import "server-only";
import type { Db } from "@/lib/server/supabase";
import { badRequest, fromDbError } from "@/lib/api/errors";
import { checkWql, type CheckedClause, type CheckedQuery } from "@/lib/shared/wql/check";
import { WqlError, type Clause, type Node, type Value } from "@/lib/shared/wql/parse";
import { resolveTime } from "@/lib/shared/wql/time";

/**
 * WL-31: turns a checked WQL query into one PostgREST filter (a logic tree like
 * and(status_id.in.(…),or(…))) plus a sort, for tickets (view work_item_list), docs or forms.
 * Names (statuses, people, labels…) are looked up with the person's own access, so a query
 * can never reveal or match anything they can't see. Values are always quoted.
 */

export type WqlContext = {
  userId: string;
  timeZone: string;
  now?: Date;
  /** When the query runs inside some projects (a project's ticket list): names are looked up there only. */
  projectIds?: string[];
};
export type Compiled = { kind: CheckedQuery["kind"]; filter: string | null; order: { column: string; ascending: boolean }[] };

/** Matches no row / every row (id is never null). */
const NONE = "id.is.null";
const ALL = "id.not.is.null";

/** A value inside a PostgREST filter, always quoted so commas, dots and brackets are safe. */
const q = (v: string | number | boolean) => `"${String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const list = (vs: (string | number)[]) => `(${vs.map(q).join(",")})`;
const arr = (vs: string[]) => `{${vs.map((v) => q(v)).join(",")}}`;
/** Words as a prefix full-text query: "log err" -> 'log':* & 'err':* */
const tsWords = (text: string) => {
  const words = text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean).slice(0, 8);
  return words.length ? words.map((w) => `'${w}':*`).join(" & ") : null;
};
/** ilike pattern for a phrase (PostgREST uses * as the wildcard). */
const like = (text: string) => q(`*${text.replace(/[*%_]/g, " ").trim()}*`);
const regex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function negate(f: string): string {
  if (f === NONE) return ALL;
  if (f === ALL) return NONE;
  if (f.startsWith("not.")) return f.slice(4);
  if (f.startsWith("and(") || f.startsWith("or(")) return `not.${f}`;
  const dot = f.indexOf(".");
  return `${f.slice(0, dot)}.not.${f.slice(dot + 1)}`;
}
const anyOf = (fs: string[]) => (fs.length === 0 ? NONE : fs.length === 1 ? fs[0] : fs.includes(ALL) ? ALL : `or(${fs.join(",")})`);
const allOf = (fs: string[]) => (fs.length === 0 ? ALL : fs.length === 1 ? fs[0] : fs.includes(NONE) ? NONE : `and(${fs.join(",")})`);

const lower = (s: string) => s.trim().toLowerCase();
const textOf = (v: Value) => (v.kind === "text" ? v.value : v.kind === "number" ? String(v.value) : v.kind === "relative" ? v.value : v.name);

/** Lazily loaded lookups, each once per query. */
class Names {
  private cache = new Map<string, Promise<unknown>>();
  constructor(
    private db: Db,
    private projectIds?: string[],
  ) {}
  /** Limit a per-project lookup to the projects the query runs in, so a big workspace doesn't send thousands of ids. */
  private scoped<Q extends { in: (c: string, v: string[]) => Q }>(q: Q): Q {
    return this.projectIds?.length ? q.in("project_id", this.projectIds) : q;
  }
  private once<T>(key: string, load: () => PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
    if (!this.cache.has(key)) {
      this.cache.set(key, Promise.resolve(load()).then((r) => {
        if (r.error) throw fromDbError(r.error as { code?: string; message?: string });
        return (r.data ?? []) as T;
      }));
    }
    return this.cache.get(key) as Promise<T>;
  }
  projects = () => this.once<{ id: string; key: string; name: string }[]>("projects", () => this.db.from("projects").select("id,key,name").is("deleted_at", null));
  statuses = () => this.once<{ id: string; name: string }[]>("statuses", () => this.scoped(this.db.from("statuses").select("id,name")));
  types = () => this.once<{ id: string; name: string }[]>("types", () => this.scoped(this.db.from("work_item_types").select("id,name")));
  labels = () => this.once<{ id: string; name: string }[]>("labels", () => this.scoped(this.db.from("labels").select("id,name")));
  sprints = () => this.once<{ id: string; name: string }[]>("sprints", () => this.scoped(this.db.from("sprints").select("id,name")));
  milestones = () => this.once<{ id: string; name: string }[]>("milestones", () => this.scoped(this.db.from("milestones").select("id,name")));
  priorities = () => this.once<{ id: string; name: string }[]>("priorities", () => this.scoped(this.db.from("project_priorities").select("id,name")));
  people = () => this.once<{ user_id: string; display_name: string; email: string }[]>("people", () => this.db.from("profiles").select("user_id,display_name,email"));
  spaces = () => this.once<{ id: string; name: string }[]>("spaces", () => this.db.from("spaces").select("id,name").is("deleted_at", null));
  forms = () => this.once<{ id: string; title: string }[]>("forms", () => this.db.from("forms").select("id,title").is("deleted_at", null));
  teams = () => this.once<{ id: string; name: string; members: { user_id: string }[] }[]>("teams", () => this.db.from("teams").select("id,name,members:team_members(user_id)").is("deleted_at", null));
}

const byName = <T extends { id: string; name: string }>(rows: T[], names: string[]) => {
  const want = new Set(names.map(lower));
  return rows.filter((r) => want.has(lower(r.name))).map((r) => r.id);
};

const LEVELS = ["none", "low", "medium", "high", "urgent"] as const;
const CATEGORY: Record<string, string> = { "to do": "todo", todo: "todo", open: "todo", "in progress": "in_progress", in_progress: "in_progress", inprogress: "in_progress", done: "done", closed: "done", complete: "done" };

const TICKET_COL: Record<string, string> = {
  due: "due_date", start: "start_date", created: "created_at", updated: "updated_at", resolved: "completed_at",
  points: "story_points", hours: "estimate_hours", blocked: "is_blocked", assignee: "assignee_id", reporter: "reporter_id",
};
const TICKET_ORDER: Record<string, string[]> = {
  project: ["project_key"], key: ["project_key", "number"], status: ["status_position"], priority: ["priority"], assignee: ["assignee_id"], reporter: ["reporter_id"],
  due: ["due_date"], start: ["start_date"], created: ["created_at"], updated: ["updated_at"], resolved: ["completed_at"],
  points: ["story_points"], hours: ["estimate_hours"], title: ["title"],
};
const OTHER_COL: Record<string, string> = { created: "created_at", updated: "updated_at", creator: "created_by", editor: "updated_by", title: "title" };

/** Parse, check and compile. Mistakes become a 400 with the place of the wrong word. */
/**
 * The projects the query is limited to, when its top level says "project = X" (or IN), so
 * status, type, label and other names are only looked up in those projects. In a workspace
 * with hundreds of projects, looking them up everywhere sends thousands of ids.
 */
async function projectScope(db: Db, where: Node | null, given?: string[]): Promise<string[] | undefined> {
  const top = !where ? [] : where.type === "and" ? where.items : [where];
  const wanted = top
    .filter((n): n is Clause => n.type === "clause" && n.field.toLowerCase() === "project" && (n.op === "=" || n.op === "in"))
    .map((c) => c.values.filter((v) => v.kind === "text").map((v) => String(v.value).toLowerCase()));
  if (!wanted.length) return given;
  const { data } = await db.from("projects").select("id, key, name");
  let ids = (data ?? []).filter((p) => wanted.every((w) => w.includes(String(p.key).toLowerCase()) || w.includes(String(p.name).toLowerCase()))).map((p) => p.id as string);
  if (given?.length) ids = ids.filter((id) => given.includes(id));
  // No match: keep the names lookup as it was, so the query still says what it can't find.
  return ids.length ? ids : given;
}

export async function compileWql(db: Db, src: string, ctx: WqlContext): Promise<Compiled> {
  let checked: CheckedQuery;
  try {
    checked = checkWql(src);
  } catch (e) {
    if (e instanceof WqlError) throw badRequest(e.message, { field: "wql", start: e.pos.start, end: e.pos.end });
    throw e;
  }
  const names = new Names(db, await projectScope(db, checked.where, ctx.projectIds));
  try {
    const filter = checked.where ? await node(checked.where) : null;
    const order = checked.order.flatMap((o) =>
      (checked.kind === "ticket" ? TICKET_ORDER[o.def.name] ?? [] : [OTHER_COL[o.def.name]].filter(Boolean)).map((column) => ({ column, ascending: o.dir === "asc" })),
    );
    return { kind: checked.kind, filter, order };
  } catch (e) {
    if (e instanceof WqlError) throw badRequest(e.message, { field: "wql", start: e.pos.start, end: e.pos.end });
    throw e;
  }

  async function node(n: Node): Promise<string> {
    if (n.type === "clause") return clause(n as CheckedClause);
    if (n.type === "not") return negate(await node(n.item));
    const parts = await Promise.all(n.items.map(node));
    return n.type === "and" ? allOf(parts) : anyOf(parts);
  }

  /** Builds "the field matches one of these values"; = / IN use it as is, != / NOT IN negate it. */
  async function clause(c: CheckedClause): Promise<string> {
    const neg = c.op === "!=" || c.op === "not in" || c.op === "!~";
    if (c.op === "is empty" || c.op === "is not empty") {
      const f = await empty(c);
      return c.op === "is empty" ? f : negate(f);
    }
    if ([">", ">=", "<", "<="].includes(c.op)) return compare(c);
    const f = c.op === "~" || c.op === "!~" ? await contains(c, textOf(c.values[0])) : await equals(c);
    return neg ? negate(f) : f;
  }

  async function users(vs: Value[]): Promise<string[]> {
    const out = new Set<string>();
    for (const v of vs) {
      if (v.kind === "func") {
        if (v.name.toLowerCase() === "me" || v.name.toLowerCase() === "currentuser") out.add(ctx.userId);
        else {
          const teams = await names.teams();
          const named = v.args.map((a) => lower(textOf(a)));
          for (const t of teams) {
            const mine = named.length ? named.includes(lower(t.name)) : t.members.some((m) => m.user_id === ctx.userId);
            if (mine) t.members.forEach((m) => out.add(m.user_id));
          }
        }
        continue;
      }
      const t = lower(textOf(v));
      for (const p of await names.people()) {
        if (p.user_id === t || lower(p.email) === t || lower(p.display_name) === t) out.add(p.user_id);
      }
    }
    return [...out];
  }

  async function equals(c: CheckedClause): Promise<string> {
    const vs = c.values;
    const texts = vs.map(textOf);
    if (checked.kind === "doc") {
      switch (c.def.name) {
        case "space": return idsIn("space_id", byName(await names.spaces(), texts));
        case "creator": case "editor": return idsIn(OTHER_COL[c.def.name], await users(vs));
        case "created": case "updated": return dayEquals(OTHER_COL[c.def.name], vs[0], true);
      }
    }
    if (checked.kind === "form") {
      switch (c.def.name) {
        case "state": {
          const s = lower(texts[0]);
          if (!["draft", "live", "published"].includes(s)) throw new WqlError("A form's state is draft or live.", vs[0].pos);
          return s === "draft" ? "published_at.is.null" : "published_at.not.is.null";
        }
        case "access": return `access.in.${list(texts.map(lower))}`;
        case "creator": return idsIn("created_by", await users(vs));
        case "created": case "updated": return dayEquals(OTHER_COL[c.def.name], vs[0], true);
      }
    }
    switch (c.def.type) {
      case "project": {
        const ps = (await names.projects()).filter((p) => texts.some((t) => lower(t) === lower(p.key) || lower(t) === lower(p.name)));
        return idsIn("project_id", ps.map((p) => p.id));
      }
      case "key": return anyOf(texts.map((t) => keyMatch(t, "=", c.values[0])));
      case "status": return idsIn("status_id", byName(await names.statuses(), texts));
      case "category": {
        const cats = texts.map((t) => CATEGORY[lower(t)]);
        const bad = cats.findIndex((x) => !x);
        if (bad >= 0) throw new WqlError(`Status category is To do, In progress or Done.`, vs[bad].pos);
        return `status_category.in.${list([...new Set(cats)])}`;
      }
      case "type": return idsIn("type_id", byName(await names.types(), texts));
      case "priority": {
        const levels = texts.map(lower).filter((t) => (LEVELS as readonly string[]).includes(t));
        // A standard level (Low, High…) already matches every ticket at that level, so only
        // a project's own priority names need their ids (every project has its own copy of the
        // standard ones, and a big workspace would send thousands of them).
        const own = byName(await names.priorities(), texts.filter((t) => !(LEVELS as readonly string[]).includes(lower(t))));
        return anyOf([...(levels.length ? [`priority.in.${list(levels)}`] : []), ...(own.length ? [`priority_id.in.${list(own)}`] : [])]);
      }
      case "user": {
        const ids = await users(vs);
        if (c.def.name === "watcher") return ids.length ? `wql_watchers.ov.${arr(ids)}` : NONE;
        return idsIn(TICKET_COL[c.def.name], ids);
      }
      case "labels": {
        const ids = byName(await names.labels(), texts);
        return ids.length ? `label_ids.ov.${arr(ids)}` : NONE;
      }
      case "sprint": {
        const parts: string[] = [];
        const plain: string[] = [];
        for (const v of vs) {
          if (v.kind === "func") parts.push(`sprint_state.eq.${({ opensprints: "active", closedsprints: "closed", futuresprints: "planned" } as Record<string, string>)[v.name.toLowerCase()]}`);
          else plain.push(textOf(v));
        }
        if (plain.length) parts.push(idsIn("sprint_id", byName(await names.sprints(), plain)));
        return anyOf(parts);
      }
      case "milestone": return idsIn("milestone_id", byName(await names.milestones(), texts));
      case "ticket": return `wql_parent_key.in.${list(texts.map((t) => t.toUpperCase()))}`;
      case "form": {
        const want = new Set(texts.map(lower));
        return idsIn("form_id", (await names.forms()).filter((f) => want.has(lower(f.title))).map((f) => f.id));
      }
      case "date": return `${TICKET_COL[c.def.name]}.eq.${q(resolveTime(vs[0], ctx.timeZone, ctx.now).day)}`;
      case "datetime": return dayEquals(TICKET_COL[c.def.name], vs[0], true);
      case "number": return `${TICKET_COL[c.def.name]}.eq.${q((vs[0] as { value: number }).value)}`;
      case "bool": return `is_blocked.eq.${["true", "yes"].includes(lower(texts[0]))}`;
      // One pattern for all values: several patterns on this computed column make Postgres work it out many times.
      case "custom": return `wql_custom.imatch.${q(`\\|${regex(lower(c.def.name))}=([^|]*;)?(${texts.map((t) => regex(lower(t))).join("|")})(;[^|]*)?\\|`)}`;
      case "text": return contains(c, texts[0]);
    }
    throw new WqlError(`${c.def.name} can't use ${c.op}.`, c.opPos);
  }

  function idsIn(column: string, ids: string[]): string {
    return ids.length ? `${column}.in.${list(ids)}` : NONE;
  }

  /** "created = 2026-12-24": the whole day in the person's time zone. */
  function dayEquals(column: string, v: Value, moment: boolean): string {
    const t = resolveTime(v, ctx.timeZone, ctx.now);
    if (!moment) return `${column}.eq.${q(t.day)}`;
    if (v.kind !== "text") return `${column}.eq.${q(t.at)}`;
    const next = new Date(new Date(t.at).getTime() + 86_400_000).toISOString();
    return `and(${column}.gte.${q(t.at)},${column}.lt.${q(next)})`;
  }

  function keyMatch(text: string, op: string, v: Value): string {
    const m = /^([A-Za-z][A-Za-z0-9]{1,9})-(\d{1,9})$/.exec(text.trim());
    if (!m) throw new WqlError(`"${text}" isn't a ticket key like WL-12.`, v.pos);
    const pg = ({ "=": "eq", ">": "gt", ">=": "gte", "<": "lt", "<=": "lte" } as Record<string, string>)[op];
    return `and(project_key.eq.${q(m[1].toUpperCase())},number.${pg}.${Number(m[2])})`;
  }

  async function compare(c: CheckedClause): Promise<string> {
    const pg = ({ ">": "gt", ">=": "gte", "<": "lt", "<=": "lte" } as Record<string, string>)[c.op];
    const v = c.values[0];
    if (c.def.type === "key") return keyMatch(textOf(v), c.op, v);
    if (c.def.type === "priority") {
      const i = LEVELS.indexOf(lower(textOf(v)) as (typeof LEVELS)[number]);
      if (i < 0) throw new WqlError("Compare priorities by level: None, Low, Medium, High or Urgent.", v.pos);
      const keep = LEVELS.filter((_, j) => (c.op === ">" ? j > i : c.op === ">=" ? j >= i : c.op === "<" ? j < i : j <= i));
      return keep.length ? `priority.in.${list([...keep])}` : NONE;
    }
    const column = checked.kind === "ticket" ? TICKET_COL[c.def.name] : OTHER_COL[c.def.name];
    if (c.def.type === "number") return `${column}.${pg}.${q((v as { value: number }).value)}`;
    const t = resolveTime(v, ctx.timeZone, ctx.now);
    if (c.def.type === "date") return `${column}.${pg}.${q(t.day)}`;
    // A plain date on a moment field means the whole day: "> 2026-12-24" starts after that day.
    if (v.kind === "text" && !/[ T]/.test(v.value) && (c.op === ">" || c.op === "<=")) {
      const next = new Date(new Date(t.at).getTime() + 86_400_000).toISOString();
      return `${column}.${c.op === ">" ? "gte" : "lt"}.${q(next)}`;
    }
    return `${column}.${pg}.${q(t.at)}`;
  }

  async function contains(c: CheckedClause, text: string): Promise<string> {
    const ts = tsWords(text);
    const fts = (column: string) => (ts ? [`${column}.fts(simple).${q(ts)}`] : []);
    if (c.def.type === "custom") return `wql_custom.imatch.${q(`\\|${regex(lower(c.def.name))}=[^|]*${regex(lower(text))}`)}`;
    if (!text.trim()) throw new WqlError("Write some words to look for.", c.values[0]?.pos ?? c.opPos);
    if (checked.kind === "doc") return c.def.name === "title" ? `title.ilike.${like(text)}` : anyOf([...fts("search_vector"), `title.ilike.${like(text)}`]);
    if (checked.kind === "form") return c.def.name === "title" ? `title.ilike.${like(text)}` : anyOf([`wql_text.ilike.${like(text)}`]);
    switch (c.def.name) {
      case "title": return `title.ilike.${like(text)}`;
      case "description": return `wql_description.ilike.${like(text)}`;
      case "comment": return anyOf(fts("wql_comments"));
      default: return anyOf([...fts("search_vector"), `title.ilike.${like(text)}`, ...fts("wql_comments")]);
    }
  }

  async function empty(c: CheckedClause): Promise<string> {
    if (checked.kind !== "ticket") {
      const col = OTHER_COL[c.def.name];
      if (!col) throw new WqlError(`${c.def.name} is never empty.`, c.opPos);
      return `${col}.is.null`;
    }
    switch (c.def.type) {
      case "labels": return "label_ids.eq.{}";
      case "user": return c.def.name === "watcher" ? "wql_watchers.eq.{}" : `${TICKET_COL[c.def.name]}.is.null`;
      case "sprint": return "sprint_id.is.null";
      case "milestone": return "milestone_id.is.null";
      case "ticket": return "parent_id.is.null";
      case "form": return "form_id.is.null";
      case "status": return NONE;
      case "custom": return negate(`wql_custom.imatch.${q(`\\|${regex(lower(c.def.name))}=`)}`);
      case "text":
        if (c.def.name === "description") return anyOf(["wql_description.is.null", 'wql_description.eq.""']);
        if (c.def.name === "comment") return negate(`wql_comments.neq.${q("")}`);
        return NONE;
      default: {
        const col = TICKET_COL[c.def.name];
        if (!col) throw new WqlError(`${c.def.name} is never empty.`, c.opPos);
        return `${col}.is.null`;
      }
    }
  }
}

/** Apply a compiled filter (one condition or a logic tree) and its sort to a query. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applyWql<Q extends { or: (f: string) => any; order: (c: string, o: { ascending: boolean; nullsFirst?: boolean }) => any }>(qb: Q, c: Compiled, withOrder = true): Q {
  let out = qb;
  if (c.filter) out = out.or(c.filter);
  if (withOrder) for (const o of c.order) out = out.order(o.column, { ascending: o.ascending, nullsFirst: false });
  return out;
}

/** The person's time zone (for "today", "startOfWeek()" and plain dates), UTC when unset or unknown. */
export async function wqlContext(db: Db, userId: string): Promise<WqlContext> {
  const { data } = await db.from("profiles").select("time_zone").eq("user_id", userId).maybeSingle();
  let timeZone = data?.time_zone || "UTC";
  try {
    new Intl.DateTimeFormat("en", { timeZone });
  } catch {
    timeZone = "UTC";
  }
  return { userId, timeZone };
}

export const WQL_DOC_COLS = "id,title,icon,space_id,created_by,updated_by,created_at,updated_at,space:spaces(name)";
export const WQL_FORM_COLS = "id,title,access,published_at,response_count,last_response_at,created_by,created_at,updated_at";

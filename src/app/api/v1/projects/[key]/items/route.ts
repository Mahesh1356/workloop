import { createHash } from "node:crypto";
import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { badRequest, fromDbError } from "@/lib/api/errors";
import { plainDate } from "@/lib/shared/schemas";
import { rankBetween } from "@/lib/shared/rank";
import type { Json } from "@/lib/db/types";
import {
  ITEM_LIST_COLS,
  cleanSearch,
  createItemBody,
  csv,
  descriptionPatch,
  keyParam,
  loadItemRow,
  newItemComponents,
  notifyNewMentions,
  prefixTsQuery,
  replaceComponents,
  resolveProject,
  saveCustomFields,
} from "../../../items/_lib/items";
import { applyWql, compileWql, wqlContext } from "@/lib/server/wql";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CATEGORIES = new Set(["todo", "in_progress", "done"]);
const PRIORITIES = new Set(["none", "low", "medium", "high", "urgent"]);

const listQuery = z.object({
  status: z.string().max(4000).optional(),
  assignee: z.string().max(4000).optional(),
  label: z.string().max(4000).optional(),
  /** Component ids, or "none" (no component). */
  component: z.string().max(4000).optional(),
  priority: z.string().max(200).optional(),
  type: z.string().max(4000).optional(),
  sprint: z.string().max(4000).optional(),
  milestone: z.string().max(4000).optional(),
  /** "any" (from any form), "none" (not from a form) or form ids. */
  form: z.string().max(4000).optional(),
  parent: z.string().max(100).optional(),
  due_before: plainDate.optional(),
  due_after: plainDate.optional(),
  q: z.string().max(200).optional(),
  /** WL-31: a WQL query (tickets only), on top of the other filters. Its ORDER BY wins over sort. */
  wql: z.string().max(2000).optional(),
  include_done: z.enum(["0", "1"]).default("1"),
  updated_since: z.iso.datetime({ offset: true }).optional(),
  sort: z.enum(["rank", "updated", "created", "priority", "due", "number"]).default("rank"),
  dir: z.enum(["asc", "desc"]).optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(500),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

function ids(list: string[], what: string): string[] {
  const bad = list.find((v) => !UUID_RE.test(v));
  if (bad) throw badRequest(`Invalid ${what}: ${bad}`);
  return list;
}

/**
 * Ticket list for a project. All filtering, sorting and paging run in Postgres
 * (view work_item_list). Replies carry an ETag so an unchanged list costs one
 * tiny query and a 304.
 */
export const GET = route({ params: keyParam, query: listQuery }, async ({ db, params, query, req, user }) => {
  const project = await resolveProject(db, params.key);
  const ifNoneMatch = req.headers.get("if-none-match");

  const etagP = db.rpc("items_etag", { p_project: project.id });
  const makeTag = (marker: string) =>
    `W/"${createHash("sha1").update(`${project.id}|${user.id}|${marker}|${req.nextUrl.search}`).digest("base64url").slice(0, 27)}"`;

  if (ifNoneMatch) {
    const marker = must(await etagP) as string;
    const tag = makeTag(marker);
    if (ifNoneMatch.split(",").some((t) => t.trim() === tag)) {
      return new Response(null, { status: 304, headers: { ETag: tag, "Cache-Control": "private, no-cache" } });
    }
  }

  let qb = db.from("work_item_list").select(ITEM_LIST_COLS, { count: "exact" }).eq("project_id", project.id);
  const orGroups: string[] = [];

  // Delta fetch: everything changed since a moment, trashed rows included as tombstones.
  if (query.updated_since) qb = qb.gt("updated_at", query.updated_since);
  else qb = qb.is("deleted_at", null);

  if (query.status) {
    const vals = csv(query.status);
    const cats = vals.filter((v) => CATEGORIES.has(v));
    const sids = ids(vals.filter((v) => !CATEGORIES.has(v)), "status");
    const parts = [
      ...(sids.length ? [`status_id.in.(${sids.join(",")})`] : []),
      ...(cats.length ? [`status_category.in.(${cats.join(",")})`] : []),
    ];
    if (parts.length) orGroups.push(parts.join(","));
  }
  if (query.include_done === "0") qb = qb.neq("status_category", "done");

  if (query.assignee) {
    const vals = csv(query.assignee).map((v) => (v === "me" ? user.id : v));
    const none = vals.includes("none");
    const aids = ids(vals.filter((v) => v !== "none"), "assignee");
    const parts = [...(aids.length ? [`assignee_id.in.(${aids.join(",")})`] : []), ...(none ? ["assignee_id.is.null"] : [])];
    if (parts.length) orGroups.push(parts.join(","));
  }
  if (query.label) {
    const lids = ids(csv(query.label), "label");
    if (lids.length) qb = qb.overlaps("label_ids", lids);
  }
  if (query.component) {
    const vals = csv(query.component);
    const cids = ids(vals.filter((v) => v !== "none"), "component");
    const parts = [
      ...(cids.length ? [`component_ids.ov.{${cids.map((c) => `"${c}"`).join(",")}}`] : []),
      ...(vals.includes("none") ? ["component_ids.eq.{}"] : []),
    ];
    if (parts.length) orGroups.push(parts.join(","));
  }
  if (query.priority) {
    const ps = csv(query.priority).filter((p) => PRIORITIES.has(p)) as ("none" | "low" | "medium" | "high" | "urgent")[];
    if (ps.length) qb = qb.in("priority", ps);
  }
  if (query.type) {
    const tids = ids(csv(query.type), "type");
    if (tids.length) qb = qb.in("type_id", tids);
  }
  if (query.sprint) {
    const vals = csv(query.sprint);
    const sids = ids(vals.filter((v) => v !== "none" && v !== "active"), "sprint");
    const parts = [
      ...(sids.length ? [`sprint_id.in.(${sids.join(",")})`] : []),
      ...(vals.includes("none") ? ["sprint_id.is.null"] : []),
      ...(vals.includes("active") ? ["sprint_state.eq.active"] : []),
    ];
    if (parts.length) orGroups.push(parts.join(","));
  }
  if (query.milestone) {
    const vals = csv(query.milestone);
    const mids = ids(vals.filter((v) => v !== "none"), "milestone");
    const parts = [...(mids.length ? [`milestone_id.in.(${mids.join(",")})`] : []), ...(vals.includes("none") ? ["milestone_id.is.null"] : [])];
    if (parts.length) orGroups.push(parts.join(","));
  }
  if (query.form) {
    const vals = csv(query.form);
    const fids = ids(vals.filter((v) => v !== "any" && v !== "none"), "form");
    const parts = [
      ...(fids.length ? [`form_id.in.(${fids.join(",")})`] : []),
      ...(vals.includes("any") ? ["form_id.not.is.null"] : []),
      ...(vals.includes("none") ? ["form_id.is.null"] : []),
    ];
    if (parts.length) orGroups.push(parts.join(","));
  }
  if (query.parent) {
    if (query.parent === "none") qb = qb.is("parent_id", null);
    else qb = qb.eq("parent_id", ids([query.parent], "parent")[0]!);
  }
  if (query.due_before) qb = qb.lte("due_date", query.due_before);
  if (query.due_after) qb = qb.gte("due_date", query.due_after);

  if (query.q) {
    const text = cleanSearch(query.q);
    const ts = prefixTsQuery(text);
    const parts: string[] = [];
    if (ts) parts.push(`search_vector.fts(simple)."${ts}"`);
    if (text) parts.push(`title.ilike."*${text}*"`);
    const num = text.match(/^(?:[A-Za-z][A-Za-z0-9]{1,5}-)?(\d{1,9})$/);
    if (num) parts.push(`number.eq.${Number(num[1])}`);
    if (parts.length) orGroups.push(parts.join(","));
  }

  let wqlSorted = false;
  if (query.wql?.trim()) {
    const compiled = await compileWql(db, query.wql, await wqlContext(db, user.id));
    if (compiled.kind !== "ticket") throw badRequest("This list shows tickets. Remove kind = … from the query.", { field: "wql" });
    qb = applyWql(qb, compiled);
    wqlSorted = compiled.order.length > 0;
  }

  if (orGroups.length === 1) qb = qb.or(orGroups[0]!);
  else if (orGroups.length > 1) qb = qb.or(`and(${orGroups.map((g) => `or(${g})`).join(",")})`);

  const asc = (def: boolean) => (query.dir ? query.dir === "asc" : def);
  switch (wqlSorted ? "wql" : query.sort) {
    case "wql":
      break;
    case "updated":
      qb = qb.order("updated_at", { ascending: asc(false) });
      break;
    case "created":
      qb = qb.order("created_at", { ascending: asc(false) });
      break;
    case "priority":
      qb = qb.order("priority", { ascending: asc(false) }).order("rank");
      break;
    case "due":
      qb = qb.order("due_date", { ascending: asc(true), nullsFirst: false }).order("rank");
      break;
    case "number":
      qb = qb.order("number", { ascending: asc(false) });
      break;
    default:
      qb = qb.order("rank", { ascending: asc(true) });
  }
  qb = qb.order("number").range(query.offset, query.offset + query.limit - 1);

  const [list, marker] = await Promise.all([qb, ifNoneMatch ? Promise.resolve(null) : etagP]);
  if (list.error) throw fromDbError(list.error);
  const tagSource = ifNoneMatch ? must(await etagP) : marker ? must(marker) : "";
  const tag = makeTag(String(tagSource));
  return Response.json(
    { items: list.data ?? [], total: list.count ?? 0, project: { id: project.id, key: project.key } },
    { headers: { ETag: tag, "Cache-Control": "private, no-cache" } },
  );
});

/** Create a ticket: defaults (status, type, rank) come from one SQL call, the number from create_work_item. */
export const POST = route({ usage: "ticket_created", params: keyParam, body: createItemBody }, async ({ db, params, body, user, source, track }) => {
  const project = await resolveProject(db, params.key);
  const defaults = must(await db.rpc("item_create_defaults", { p_project: project.id })) as {
    status_id: string | null;
    type_id: string | null;
    subtask_type_id: string | null;
    last_rank: string | null;
  };
  const status_id = body.status_id ?? defaults.status_id;
  const type_id = body.type_id ?? (body.parent_id && defaults.subtask_type_id ? defaults.subtask_type_id : defaults.type_id);
  if (!status_id || !type_id) throw badRequest("This project has no statuses or ticket types yet");

  // Nobody chosen (not even "no assignee"): a component's default assignee gets the ticket.
  const byComponent = body.component_ids?.length ? await newItemComponents(db, project.id, body.component_ids, body.assignee_id === undefined) : null;
  const assignee_id = body.assignee_id ?? byComponent;

  const payload = {
    project_id: project.id,
    title: body.title,
    ...descriptionPatch(body.description ?? null),
    type_id,
    status_id,
    priority: body.priority ?? "none",
    priority_id: body.priority_id ?? null,
    assignee_id,
    parent_id: body.parent_id ?? null,
    sprint_id: body.sprint_id ?? null,
    milestone_id: body.milestone_id ?? null,
    story_points: body.story_points ?? null,
    estimate_hours: body.estimate_hours ?? null,
    start_date: body.start_date ?? null,
    due_date: body.due_date ?? null,
    is_blocked: body.is_blocked ?? false,
    pr_url: body.pr_url ?? null,
    rank: body.rank ?? rankBetween(defaults.last_rank, null),
    // Who made it: web, mobile or ai (WL-55). Shown in the app and counted in usage statistics.
    created_via: source,
  };
  const created = must(await db.rpc("create_work_item", { p: payload as unknown as Json })) as { id: string };

  await Promise.all([
    body.label_ids?.length
      ? db
          .from("work_item_labels")
          .insert([...new Set(body.label_ids)].map((label_id) => ({ work_item_id: created.id, label_id })))
          .then((r) => {
            if (r.error) throw fromDbError(r.error);
          })
      : null,
    body.component_ids?.length ? replaceComponents(db, created.id, body.component_ids) : null,
    body.custom_fields ? saveCustomFields(db, created.id, body.custom_fields) : null,
    body.description ? notifyNewMentions(db, created.id, body.description, undefined, user.id).then((n) => n && track("mention_used", undefined, n)) : null,
  ]);
  const item = await loadItemRow(db, created.id);
  if (assignee_id) track("ticket_assigned");
  return Response.json({ item }, { status: 201 });
});

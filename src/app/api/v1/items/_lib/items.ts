import "server-only";
import { z } from "zod";
import { isRankKey } from "@/lib/shared/rank";
import { must } from "@/lib/api/route";
import { ApiError, badRequest, fromDbError, notFound } from "@/lib/api/errors";
import type { Db } from "@/lib/server/supabase";
import type { Json } from "@/lib/db/types";
import { plainDate, priority, tiptapDoc, uuid } from "@/lib/shared/schemas";
import { assertDocSize, mentionedUserIds, toPlainText } from "@/lib/shared/tiptap";

/** Columns of public.work_item_list returned to the browser (search_vector stays in the database). */
export const ITEM_LIST_COLS =
  "id,project_id,project_key,number,key,title,type_id,status_id,status_category,priority,assignee_id,reporter_id,parent_id," +
  "sprint_id,milestone_id,story_points,start_date,due_date,rank,is_blocked,pr_url,completed_at,version,created_at,updated_at," +
  "deleted_at,label_ids,children,children_done,estimate_hours,form_id,priority_id,component_ids";

/** Columns of public.work_items (no description, no search vector). */
export const ITEM_TABLE_COLS =
  "id,project_id,number,title,type_id,status_id,priority,assignee_id,reporter_id,parent_id,sprint_id,milestone_id,story_points," +
  "start_date,due_date,rank,is_blocked,pr_url,completed_at,version,created_at,updated_at,deleted_at,estimate_hours,form_id,form_response_id,priority_id";

export const ACTIVITY_COLS = "id,actor_id,actor_label,action,entity_type,entity_id,summary,before,after,created_at";

export const PROJECT_COLS = "id,key,name,icon,color,method,estimate_type,point_scale,visibility,archived_at";

export type ProjectLite = {
  id: string;
  key: string;
  name: string;
  icon: string | null;
  color: string | null;
  method: "scrum" | "kanban";
  estimate_type: "points" | "none";
  point_scale: number[];
  visibility: "private" | "workspace";
  archived_at: string | null;
};

/** Find a project by key or old key. RLS hides projects the caller can't see, so those read as 404. */
export async function resolveProject(db: Db, key: string): Promise<ProjectLite> {
  const r = await db.rpc("project_by_key", { p_key: key.toUpperCase() }).select(PROJECT_COLS).maybeSingle();
  if (r.error) throw fromDbError(r.error);
  if (!r.data) throw notFound("Project not found");
  return r.data as unknown as ProjectLite;
}

export const keyParam = z.object({ key: z.string().regex(/^[A-Za-z][A-Za-z0-9]{1,5}$/, "Invalid project key") });
export const idParam = z.object({ id: uuid });

const prUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((s) => {
    try {
      const u = new URL(s);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch {
      return false;
    }
  }, "Use a full http(s) link");

/** Editable ticket fields shared by create and update. */
export const itemFields = {
  title: z.string().trim().min(1, "Enter a title").max(500),
  description: tiptapDoc.nullable(),
  type_id: uuid,
  status_id: uuid,
  priority,
  assignee_id: uuid.nullable(),
  parent_id: uuid.nullable(),
  sprint_id: uuid.nullable(),
  milestone_id: uuid.nullable(),
  story_points: z.number().int().min(0).max(1000).nullable(),
  estimate_hours: z.number().min(0).max(10000).multipleOf(0.25).nullable(),
  start_date: plainDate.nullable(),
  due_date: plainDate.nullable(),
  is_blocked: z.boolean(),
  pr_url: prUrl.nullable().or(z.literal("").transform(() => null)),
  rank: z.string().min(1).max(200).refine(isRankKey, "Not a valid position. Leave rank out and Workloop places the ticket."),
};

const customValues = z.record(z.string(), z.unknown()).refine((o) => Object.keys(o).length <= 100, "Too many fields");

export const createItemBody = z.object({
  ...itemFields,
  type_id: uuid.optional(),
  status_id: uuid.optional(),
  priority: priority.optional(),
  /** One of the project's own priorities; wins over `priority` (which then follows it). */
  priority_id: uuid.optional(),
  description: tiptapDoc.nullable().optional(),
  assignee_id: uuid.nullable().optional(),
  parent_id: uuid.nullable().optional(),
  sprint_id: uuid.nullable().optional(),
  milestone_id: uuid.nullable().optional(),
  story_points: itemFields.story_points.optional(),
  estimate_hours: itemFields.estimate_hours.optional(),
  start_date: plainDate.nullable().optional(),
  due_date: plainDate.nullable().optional(),
  is_blocked: z.boolean().optional(),
  pr_url: itemFields.pr_url.optional(),
  rank: itemFields.rank.optional(),
  label_ids: z.array(uuid).max(50).optional(),
  /** Components of the ticket's project. Without assignee_id, the first one with a default assignee decides who gets the ticket. */
  component_ids: z.array(uuid).max(50).optional(),
  custom_fields: customValues.optional(),
});

export const updateItemBody = z
  .object({
    version: z.number().int().min(1),
    title: itemFields.title.optional(),
    description: itemFields.description.optional(),
    type_id: uuid.optional(),
    status_id: uuid.optional(),
    priority: priority.optional(),
    priority_id: uuid.optional(),
    assignee_id: uuid.nullable().optional(),
    parent_id: uuid.nullable().optional(),
    sprint_id: uuid.nullable().optional(),
    milestone_id: uuid.nullable().optional(),
    story_points: itemFields.story_points.optional(),
  estimate_hours: itemFields.estimate_hours.optional(),
    start_date: plainDate.nullable().optional(),
    due_date: plainDate.nullable().optional(),
    is_blocked: z.boolean().optional(),
    pr_url: itemFields.pr_url.optional(),
    rank: itemFields.rank.optional(),
    label_ids: z.array(uuid).max(50).optional(),
    component_ids: z.array(uuid).max(50).optional(),
    custom_fields: customValues.optional(),
  })
  .strict();

export const SIMPLE_FIELDS = [
  "title",
  "type_id",
  "status_id",
  "priority",
  "priority_id",
  "assignee_id",
  "parent_id",
  "sprint_id",
  "milestone_id",
  "story_points",
  "estimate_hours",
  "start_date",
  "due_date",
  "is_blocked",
  "pr_url",
  "rank",
] as const;

/** Description JSON plus its plain text (for search), with a size cap. */
export function descriptionPatch(doc: unknown | null | undefined) {
  if (doc === undefined) return {};
  if (doc === null) return { description: null, description_text: null };
  try {
    assertDocSize(doc);
  } catch {
    throw new ApiError("payload_too_large", "The description is too large");
  }
  return { description: doc as Json, description_text: toPlainText(doc) };
}

/** Replace the label set of one ticket (two small queries). */
export async function replaceLabels(db: Db, itemId: string, labelIds: string[]) {
  const ids = [...new Set(labelIds)];
  let del = db.from("work_item_labels").delete().eq("work_item_id", itemId);
  if (ids.length) del = del.not("label_id", "in", `(${ids.join(",")})`);
  const d = await del;
  if (d.error) throw fromDbError(d.error);
  if (ids.length) {
    const i = await db
      .from("work_item_labels")
      .upsert(ids.map((label_id) => ({ work_item_id: itemId, label_id })), { onConflict: "work_item_id,label_id", ignoreDuplicates: true });
    if (i.error) throw fromDbError(i.error);
  }
}

/** Replace the components of one ticket (two small queries). */
export async function replaceComponents(db: Db, itemId: string, componentIds: string[]) {
  const ids = [...new Set(componentIds)];
  let del = db.from("work_item_components").delete().eq("work_item_id", itemId);
  if (ids.length) del = del.not("component_id", "in", `(${ids.join(",")})`);
  const d = await del;
  if (d.error) throw fromDbError(d.error);
  if (ids.length) {
    const i = await db
      .from("work_item_components")
      .upsert(ids.map((component_id) => ({ work_item_id: itemId, component_id })), { onConflict: "work_item_id,component_id", ignoreDuplicates: true });
    if (i.error) throw fromDbError(i.error);
  }
}

/**
 * Before a ticket is made: check its components belong to the project, and find who it goes to
 * when nobody was chosen (the first component with a default assignee who can see the project).
 */
export async function newItemComponents(db: Db, projectId: string, componentIds: string[], needAssignee: boolean): Promise<string | null> {
  const ids = [...new Set(componentIds)];
  const [found, who] = await Promise.all([
    db.from("project_components").select("id").eq("project_id", projectId).in("id", ids),
    needAssignee ? db.rpc("component_default_assignee", { p_project: projectId, p_components: ids }) : null,
  ]);
  if (found.error) throw fromDbError(found.error);
  if (found.data.length !== ids.length) throw badRequest("Pick components of this project");
  if (who?.error) throw fromDbError(who.error);
  return who?.data ?? null;
}

/** Save custom field values: null/undefined/"" removes a value. */
export async function saveCustomFields(db: Db, itemId: string, values: Record<string, unknown>) {
  const entries = Object.entries(values);
  const bad = entries.find(([k]) => !uuid.safeParse(k).success);
  if (bad) throw badRequest(`Unknown custom field ${bad[0]}`);
  const set = entries.filter(([, v]) => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0));
  const setKeys = new Set(set.map(([k]) => k));
  const clear = entries.map(([k]) => k).filter((k) => !setKeys.has(k));
  if (set.length) {
    const r = await db
      .from("custom_field_values")
      .upsert(set.map(([field_id, value]) => ({ work_item_id: itemId, field_id, value: value as Json })), { onConflict: "work_item_id,field_id" });
    if (r.error) throw fromDbError(r.error);
  }
  if (clear.length) {
    const r = await db.from("custom_field_values").delete().eq("work_item_id", itemId).in("field_id", clear);
    if (r.error) throw fromDbError(r.error);
  }
}

/** Notify people newly mentioned in a description or comment. Failures never block the save. */
export async function notifyNewMentions(db: Db, itemId: string, doc: unknown, previous?: unknown, me?: string) {
  const before = new Set(previous ? mentionedUserIds(previous) : []);
  const ids = mentionedUserIds(doc).filter((id) => !before.has(id) && id !== me && uuid.safeParse(id).success).slice(0, 50);
  if (!ids.length) return 0;
  const r = await db.rpc("notify_mentions", { p_entity_type: "work_item", p_entity_id: itemId, p_user_ids: ids });
  if (r.error) {
    console.warn("[workloop] notify_mentions failed", r.error.message);
    return 0;
  }
  return r.data ?? 0;
}

/** Load one list row (work_item_list) plus description, used as the reply after writes. */
export async function loadItemRow(db: Db, id: string, withDescription = true) {
  const [row, desc] = await Promise.all([
    db.from("work_item_list").select(ITEM_LIST_COLS).eq("id", id).maybeSingle(),
    withDescription ? db.from("work_items").select("description").eq("id", id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  const item = must(row, "Ticket not found") as unknown as Record<string, unknown>;
  if (desc.error) throw fromDbError(desc.error);
  return withDescription ? { ...item, description: (desc.data as { description: Json } | null)?.description ?? null } : item;
}

/** Split a comma list from the query string. */
export function csv(v: string | undefined): string[] {
  return (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 100);
}

/** Make free text safe for PostgREST filter strings and to_tsquery: letters, digits, spaces and dashes only. */
export function cleanSearch(q: string): string {
  return q
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

/** Prefix full-text query: "log err" -> 'log':* & 'err':* */
export function prefixTsQuery(q: string): string | null {
  const words = cleanSearch(q)
    .split(" ")
    .map((w) => w.replace(/^-+|-+$/g, ""))
    .filter((w) => w.length > 0)
    .slice(0, 8);
  if (!words.length) return null;
  return words.map((w) => `'${w}':*`).join(" & ");
}

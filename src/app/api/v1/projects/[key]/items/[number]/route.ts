import { z } from "zod";
import { route } from "@/lib/api/route";
import { fromDbError, notFound } from "@/lib/api/errors";
import { ACTIVITY_COLS, ITEM_LIST_COLS, ITEM_TABLE_COLS, resolveProject } from "../../../../items/_lib/items";

const params = z.object({
  key: z.string().regex(/^[A-Za-z][A-Za-z0-9]{1,5}$/),
  number: z.coerce.number().int().min(1).max(2_000_000_000),
});

const LINKED = "id,number,title,status_id,deleted_at,project:projects(key),status:statuses(name,category,color)";
const PERSON = "user_id,display_name,avatar_path,email";

type Linked = {
  id: string;
  number: number;
  title: string;
  status_id: string;
  deleted_at: string | null;
  project: { key: string } | null;
  status: { name: string; category: string; color: string | null } | null;
};

function linkedItem(x: Linked | null) {
  if (!x) return null;
  return {
    id: x.id,
    number: x.number,
    key: `${x.project?.key ?? "?"}-${x.number}`,
    project_key: x.project?.key ?? null,
    title: x.title,
    status_id: x.status_id,
    status: x.status,
    deleted_at: x.deleted_at,
  };
}

/**
 * Full ticket for the sheet and the ticket page. One lookup for the ticket, then
 * the related lists in parallel (each one a small indexed query, RLS applied).
 */
export const GET = route({ params }, async ({ db, params, user }) => {
  const project = await resolveProject(db, params.key);
  const head = await db
    .from("work_items")
    .select(`${ITEM_TABLE_COLS},description,labels:work_item_labels(label_id),components:work_item_components(component_id)`)
    .eq("project_id", project.id)
    .eq("number", params.number)
    .maybeSingle();
  if (head.error) throw fromDbError(head.error);
  if (!head.data) throw notFound("Ticket not found");
  const { labels, components, ...row } = head.data as unknown as Record<string, unknown> & { labels: { label_id: string }[]; components: { component_id: string }[]; id: string; parent_id: string | null };
  const id = row.id;

  const [subtasks, out, inc, watchers, attachments, docs, comments, activity, custom, parent] = await Promise.all([
    db.from("work_item_list").select(ITEM_LIST_COLS).eq("parent_id", id).is("deleted_at", null).order("rank").limit(200),
    db.from("work_item_links").select(`id,kind,created_at,item:work_items!work_item_links_to_id_fkey(${LINKED})`).eq("from_id", id).limit(200),
    db.from("work_item_links").select(`id,kind,created_at,item:work_items!work_item_links_from_id_fkey(${LINKED})`).eq("to_id", id).limit(200),
    db.from("watchers").select(`user_id,created_at,person:profiles(${PERSON})`).eq("work_item_id", id).limit(200),
    db
      .from("attachments")
      .select("id,file_name,size,mime,width,height,thumb_path,uploaded_by,created_at,status")
      .eq("work_item_id", id)
      .is("deleted_at", null)
      .eq("status", "ready")
      .order("created_at")
      .limit(200),
    db.from("doc_links").select("doc_id,created_at,doc:docs(id,title,icon,space_id,deleted_at)").eq("work_item_id", id).limit(100),
    db
      .from("comments")
      .select(`id,body,author_id,parent_id,reply_to_id,edited_at,version,created_at,author:profiles!comments_author_id_fkey(${PERSON})`)
      .eq("work_item_id", id)
      .is("deleted_at", null)
      .order("created_at")
      .limit(300),
    db.from("activity_log").select(ACTIVITY_COLS).eq("work_item_id", id).order("created_at", { ascending: false }).limit(51),
    db.from("custom_field_values").select("field_id,value,version").eq("work_item_id", id),
    row.parent_id
      ? db.from("work_item_list").select("id,number,key,title,status_id,status_category").eq("id", row.parent_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  for (const r of [subtasks, out, inc, watchers, attachments, docs, comments, activity, custom, parent]) {
    if (r.error) throw fromDbError(r.error);
  }

  const outLinks = (out.data ?? []).map((l) => ({
    id: l.id,
    kind: l.kind as string,
    created_at: l.created_at,
    item: linkedItem(l.item as unknown as Linked),
  }));
  const reverse: Record<string, string> = { blocks: "blocked_by", duplicates: "duplicated_by", relates: "relates" };
  const inLinks = (inc.data ?? []).map((l) => ({
    id: l.id,
    kind: reverse[l.kind] ?? l.kind,
    created_at: l.created_at,
    item: linkedItem(l.item as unknown as Linked),
  }));

  const watcherRows = (watchers.data ?? []).map((w) => w.person).filter(Boolean);
  const subs = subtasks.data ?? [];
  const act = activity.data ?? [];

  return {
    item: {
      ...row,
      key: `${project.key}-${params.number}`,
      project_key: project.key,
      label_ids: labels.map((l) => l.label_id),
      component_ids: components.map((c) => c.component_id),
      children: subs.length,
      children_done: subs.filter((s) => (s as unknown as { status_category: string }).status_category === "done").length,
    },
    project,
    parent: parent.data,
    subtasks: subs,
    links: [...outLinks, ...inLinks].filter((l) => l.item),
    watchers: watcherRows,
    watching: (watchers.data ?? []).some((w) => w.user_id === user.id),
    attachments: attachments.data ?? [],
    docs: (docs.data ?? []).map((d) => d.doc).filter((d) => d && !(d as { deleted_at: string | null }).deleted_at),
    comments: comments.data ?? [],
    activity: act.slice(0, 50),
    activity_has_more: act.length > 50,
    custom_values: Object.fromEntries((custom.data ?? []).map((c) => [c.field_id, c.value])),
  };
});

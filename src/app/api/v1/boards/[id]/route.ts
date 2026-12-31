import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, fromDbError, notFound } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import { applyWql } from "@/lib/server/wql";
import { MAX_BOARD_ITEMS } from "@/lib/shared/combined-board";
import { ITEM_LIST_COLS } from "../../items/_lib/items";
import { BOARD_COLS, checkBoardWql, checkProject, patchBody, sharesOf } from "../_lib";

const params = z.object({ id: z.uuid() });

type Row = {
  id: string;
  project_id: string;
  project_key: string;
  number: number;
  key: string;
  title: string;
  type_id: string;
  status_id: string;
  status_category: "todo" | "in_progress" | "done";
  priority: string;
  priority_id: string | null;
  assignee_id: string | null;
  parent_id: string | null;
  sprint_id: string | null;
  milestone_id: string | null;
  story_points: number | null;
  start_date: string | null;
  due_date: string | null;
  rank: string;
  is_blocked: boolean;
  completed_at: string | null;
  version: number;
  label_ids: string[] | null;
  children: number | null;
  children_done: number | null;
  form_id: string | null;
};

/**
 * WL-26: one combined board with its tickets (up to 500, only those I may see), every status of
 * the projects they come from (for the columns and the status picker on each card), and the
 * projects, types, labels and people the cards need. A saved query that no longer works (a
 * project renamed, a field removed) comes back as `wql_error`, so the owner can fix it.
 */
export const GET = route({ auth: "member", params }, async ({ db, params, user }) => {
  const found = await db.from("boards").select(BOARD_COLS).eq("id", params.id).maybeSingle();
  if (found.error) throw fromDbError(found.error);
  if (!found.data) throw notFound("Board not found");
  const board = found.data;
  const mine = board.owner_id === user.id;
  const shares = mine ? (await sharesOf(db, [board.id])).get(board.id)! : null;
  const { data: ownerRow } = mine
    ? { data: null }
    : await db.from("profiles").select("user_id,display_name,avatar_path").eq("user_id", board.owner_id).maybeSingle();
  const head = { board: { ...board, mine, shares, owner: ownerRow ?? null } };

  let compiled;
  try {
    compiled = await checkBoardWql(db, user.id, board.wql);
  } catch (e) {
    if (e instanceof ApiError && e.status === 400) {
      return {
        ...head,
        wql_error: { message: e.message, details: e.details ?? null },
        items: [],
        total: 0,
        truncated: false,
        statuses: [],
        projects: [],
        types: [],
        labels: [],
        people: [],
      };
    }
    throw e;
  }

  let qb = applyWql(db.from("work_item_list").select(ITEM_LIST_COLS, { count: "exact" }).is("deleted_at", null), compiled);
  if (!compiled.order.length) qb = qb.order("rank");
  const r = await qb.order("id").range(0, MAX_BOARD_ITEMS - 1);
  if (r.error) throw fromDbError(r.error);
  const rows = (r.data ?? []) as unknown as Row[];
  const total = r.count ?? rows.length;

  const pids = [...new Set(rows.map((i) => i.project_id))];
  const parentIds = [...new Set(rows.map((i) => i.parent_id).filter((x): x is string => !!x))];
  const people = [...new Set(rows.map((i) => i.assignee_id).filter((x): x is string => !!x))];
  const none = Promise.resolve({ data: [], error: null });
  const [st, pr, ty, lb, pe, pa] = await Promise.all([
    pids.length ? db.from("statuses").select("id,project_id,name,category,color,position,wip_limit").in("project_id", pids).order("position") : none,
    pids.length ? db.from("projects").select("id,key,name,icon,color").in("id", pids).order("key") : none,
    pids.length ? db.from("work_item_types").select("id,project_id,name,icon,color,level,hidden").in("project_id", pids) : none,
    pids.length ? db.from("labels").select("id,project_id,name,color").in("project_id", pids) : none,
    people.length ? db.from("profiles").select("user_id,display_name,avatar_path").in("user_id", people).order("display_name") : none,
    parentIds.length ? db.from("work_item_list").select("id,key,title").in("id", parentIds) : none,
  ]);
  for (const x of [st, pr, ty, lb, pe, pa]) if (x.error) throw fromDbError(x.error);
  const parents = new Map(((pa.data ?? []) as unknown as { id: string; key: string; title: string }[]).map((p) => [p.id, p]));

  const items = rows.map((i) => ({
    id: i.id,
    project_id: i.project_id,
    number: i.number,
    key: i.key,
    title: i.title,
    status_id: i.status_id,
    category: i.status_category,
    priority: i.priority,
    priority_id: i.priority_id,
    assignee_id: i.assignee_id,
    story_points: i.story_points,
    type_id: i.type_id,
    labels: i.label_ids ?? [],
    start_date: i.start_date,
    due_date: i.due_date,
    is_blocked: i.is_blocked,
    rank: i.rank,
    parent_id: i.parent_id,
    version: i.version,
    sprint_id: i.sprint_id,
    milestone_id: i.milestone_id,
    completed_at: i.completed_at,
    children: i.children ?? 0,
    children_done: i.children_done ?? 0,
    form_id: i.form_id,
    parent: i.parent_id ? (parents.get(i.parent_id) ?? null) : null,
  }));
  return {
    ...head,
    wql_error: null,
    items,
    total,
    truncated: total > rows.length,
    statuses: st.data ?? [],
    projects: pr.data ?? [],
    types: ty.data ?? [],
    labels: lb.data ?? [],
    people: pe.data ?? [],
  };
});

/** Change my board: name, query, home project, columns or rows. */
export const PATCH = route({ auth: "member", params, body: patchBody }, async ({ db, params, body, user }) => {
  const patch: { name?: string; wql?: string; project_id?: string | null; columns?: never; swimlane?: string } = {};
  if (body.name !== undefined) patch.name = body.name;
  if (body.wql !== undefined) {
    await checkBoardWql(db, user.id, body.wql);
    patch.wql = body.wql;
  }
  if (body.project_id !== undefined) {
    await checkProject(db, body.project_id);
    patch.project_id = body.project_id;
  }
  if (body.columns !== undefined) patch.columns = body.columns as never;
  if (body.swimlane !== undefined) patch.swimlane = body.swimlane;
  const board = await updateVersioned(db, "boards", params.id, body.version, patch, BOARD_COLS);
  return { board };
});

/** Delete my board. The tickets stay where they are. */
export const DELETE = route({ auth: "member", params }, async ({ db, params }) => {
  const { data, error } = await db.from("boards").delete().eq("id", params.id).select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw notFound("Board not found");
  return { ok: true };
});

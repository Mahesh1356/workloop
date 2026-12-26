import { createHash } from "node:crypto";
import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { ITEM_LIST_COLS } from "../items/_lib/items";

const query = z.object({
  /** Whose tickets: assigned to me (default), reported by me, or ones I watch. */
  scope: z.enum(["assigned", "reported", "watching"]).default("assigned"),
  /** Also tickets finished in the last N days (0: open only). */
  done_days: z.coerce.number().int().refine((n) => [0, 7, 30].includes(n), "0, 7 or 30").default(0),
});

/**
 * My tickets across every project I can see: open ones assigned to me by default, or ones I
 * reported or watch, optionally with ones finished recently. Also the sprints they're in.
 * The default list carries an ETag: send it back as If-None-Match and an unchanged list costs
 * one tiny query and a 304 with no body.
 */
export const GET = route({ query }, async ({ db, user, req, query: q }) => {
  const plain = q.scope === "assigned" && q.done_days === 0;
  const ifNoneMatch = plain ? req.headers.get("if-none-match") : null;
  const etagP = plain ? db.rpc("my_work_etag") : null;
  const makeTag = (marker: string) => `W/"${createHash("sha1").update(`my-work|${user.id}|${marker}`).digest("base64url").slice(0, 27)}"`;
  if (ifNoneMatch && etagP) {
    const tag = makeTag(String(must(await etagP)));
    if (ifNoneMatch.split(",").some((t) => t.trim() === tag)) {
      return new Response(null, { status: 304, headers: { ETag: tag, "Cache-Control": "private, no-cache" } });
    }
  }

  let ids: string[] | null = null;
  if (q.scope === "watching") {
    const w = await db.from("watchers").select("work_item_id").eq("user_id", user.id).order("created_at", { ascending: false }).limit(500);
    ids = (must(w) ?? []).map((r) => r.work_item_id);
    if (!ids.length) return Response.json({ items: [], sprints: [] }, { headers: { "Cache-Control": "private, no-cache" } });
  }
  let list = db
    .from("work_item_list")
    .select(`${ITEM_LIST_COLS},project_name,project_color,project_icon`)
    .is("deleted_at", null)
    .eq("project_active", true);
  if (q.scope === "assigned") list = list.eq("assignee_id", user.id);
  if (q.scope === "reported") list = list.eq("reporter_id", user.id);
  if (ids) list = list.in("id", ids);
  if (q.done_days) {
    const since = new Date(Date.now() - q.done_days * 86400_000).toISOString();
    list = list.or(`status_category.neq.done,completed_at.gte.${since}`);
  } else {
    list = list.neq("status_category", "done");
  }
  const [rows, marker] = await Promise.all([
    list
      .order("due_date", { ascending: true, nullsFirst: false })
      .order("priority", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(500),
    etagP,
  ]);
  const items = must(rows) ?? [];

  // The running sprints these tickets are in (for "Your sprints").
  const sprintIds = [...new Set(items.map((i) => i.sprint_id).filter((x): x is string => !!x))];
  const sprints = sprintIds.length
    ? (must(await db.from("sprints").select("id,name,state,end_at,project_id").in("id", sprintIds).eq("state", "active")) ?? [])
    : [];

  const headers: Record<string, string> = { "Cache-Control": "private, no-cache" };
  if (marker) headers.ETag = makeTag(String(must(marker)));
  return Response.json({ items, sprints }, { headers });
});

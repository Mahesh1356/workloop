import { createHash } from "node:crypto";
import { route, must } from "@/lib/api/route";
import { ITEM_LIST_COLS } from "../items/_lib/items";

/**
 * Open tickets assigned to me across every project I can see (grouped by due
 * date in the browser). Replies carry an ETag: send it back as If-None-Match
 * and an unchanged list costs one tiny query and a 304 with no body.
 */
export const GET = route({}, async ({ db, user, req }) => {
  const ifNoneMatch = req.headers.get("if-none-match");
  const etagP = db.rpc("my_work_etag");
  const makeTag = (marker: string) => `W/"${createHash("sha1").update(`my-work|${user.id}|${marker}`).digest("base64url").slice(0, 27)}"`;
  if (ifNoneMatch) {
    const tag = makeTag(String(must(await etagP)));
    if (ifNoneMatch.split(",").some((t) => t.trim() === tag)) {
      return new Response(null, { status: 304, headers: { ETag: tag, "Cache-Control": "private, no-cache" } });
    }
  }
  const [list, marker] = await Promise.all([
    db
      .from("work_item_list")
      .select(`${ITEM_LIST_COLS},project_name,project_color,project_icon`)
      .eq("assignee_id", user.id)
      .is("deleted_at", null)
      .neq("status_category", "done")
      .eq("project_active", true)
      .order("due_date", { ascending: true, nullsFirst: false })
      .order("priority", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(500),
    etagP,
  ]);
  const items = must(list);
  return Response.json({ items }, { headers: { ETag: makeTag(String(must(marker))), "Cache-Control": "private, no-cache" } });
});

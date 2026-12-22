import { route, must } from "@/lib/api/route";
import { ITEM_LIST_COLS } from "../items/_lib/items";

/** Open tickets assigned to me across every project I can see (grouped by due date in the browser). */
export const GET = route({}, async ({ db, user }) => {
  const items = must(
    await db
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
  );
  return { items };
});

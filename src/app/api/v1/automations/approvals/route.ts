import { route } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";

/** Approvals waiting for me, newest first. */
export const GET = route({}, async ({ db, user }) => {
  const r = await db
    .from("automation_approvals")
    .select("id,question,status,expires_at,created_at,item_id,rule:automation_rules(id,name),item:work_items(number,title,project:projects(key))")
    .eq("assignee_id", user.id)
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(50);
  if (r.error) throw fromDbError(r.error);
  return { approvals: r.data ?? [] };
});

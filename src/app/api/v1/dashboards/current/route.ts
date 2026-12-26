import { z } from "zod";
import { route, must } from "@/lib/api/route";

/** Remember which of my dashboards to open next time. */
export const PUT = route({ auth: "member", perm: "dashboard.view", body: z.object({ id: z.uuid() }) }, async ({ db, body, user }) => {
  must(await db.from("dashboards").select("id").eq("id", body.id).maybeSingle(), "Dashboard not found");
  must(await db.from("dashboard_prefs").upsert({ user_id: user.id, current_id: body.id, updated_at: new Date().toISOString() }).select("current_id").single());
  return { current_id: body.id };
});

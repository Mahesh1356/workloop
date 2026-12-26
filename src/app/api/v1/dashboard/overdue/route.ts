import { route, must } from "@/lib/api/route";
import { filters } from "../_lib";

/** Overdue tickets, oldest due date first (admins). */
export const GET = route({ auth: "member", perm: "dashboard.view", query: filters.pick({ project: true, person: true }) }, async ({ db, query }) => {
  return must(await db.rpc("dashboard_overdue", { p_project: query.project ?? undefined, p_person: query.person ?? undefined, p_limit: 50 }));
});

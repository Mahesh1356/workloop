import { route, must } from "@/lib/api/route";
import { filters } from "../_lib";

/** Project health (on track / at risk / slipping), computed in SQL. Members see the projects they can view. */
export const GET = route({ auth: "member", perm: "dashboard.view", query: filters.pick({ project: true }) }, async ({ db, query }) => {
  const projects = must(await db.rpc("dashboard_health", { p_project: query.project ?? undefined }));
  return { projects };
});

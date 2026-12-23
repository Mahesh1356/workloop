import { route, must } from "@/lib/api/route";
import { filters, rangeArgs } from "../_lib";

/** Per-person workload (admins). Ordered by name: it's for balancing work, not ranking people. */
export const GET = route({ auth: "admin", query: filters, perm: "dashboard.view" }, async ({ db, query }) => {
  return must(
    await db.rpc("dashboard_workload", { p_project: query.project ?? undefined, p_person: query.person ?? undefined, ...rangeArgs(query) }),
  );
});

import { route, must } from "@/lib/api/route";
import { filters, rangeArgs } from "../_lib";

/**
 * Per-person workload, only for people the caller may see (WL-17: themselves, plus their
 * teams, projects or everyone, by role). Ordered by name: it's for balancing work, not ranking people.
 */
export const GET = route({ auth: "member", query: filters, perm: "dashboard.view" }, async ({ db, query }) => {
  return must(
    await db.rpc("dashboard_workload", { p_project: query.project ?? undefined, p_person: query.person ?? undefined, ...rangeArgs(query) }),
  );
});

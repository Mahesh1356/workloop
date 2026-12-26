import { route, must } from "@/lib/api/route";
import { filters, rangeArgs } from "../_lib";

/** Done and new tickets per week plus period totals (admins). */
export const GET = route({ auth: "member", query: filters, perm: "dashboard.view" }, async ({ db, query }) => {
  return must(
    await db.rpc("dashboard_throughput", { p_project: query.project ?? undefined, p_person: query.person ?? undefined, ...rangeArgs(query) }),
  );
});

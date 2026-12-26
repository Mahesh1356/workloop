import { route, must } from "@/lib/api/route";
import { filterArgs, queryBody } from "../_lib";

/**
 * Numbers for one dashboard widget, for a filter (date range plus conditions on any field).
 * Kinds: kpis, throughput, overdue, workload, health. The database checks people
 * permissions: filtering by a person or team you can't see is refused, and workload
 * lists only people you may see.
 */
export const POST = route({ auth: "member", perm: "dashboard.view", body: queryBody }, async ({ db, body }) => {
  const data = must(await db.rpc("analytics_query", { p_kind: body.kind, ...filterArgs(body.filter), p_limit: body.limit }));
  return { kind: body.kind, data };
});

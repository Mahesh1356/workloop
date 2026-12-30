import { route, must } from "@/lib/api/route";
import { FLOW_KINDS, filterArgs, queryBody } from "../_lib";

/**
 * Numbers for one dashboard widget, for a filter (date range plus conditions on any field).
 * Kinds: kpis, throughput, overdue, workload, health; and flow (WL-21): cycle_time, ageing,
 * cfd (cumulative flow), sprints (sprint report), breakdown (with group). The database checks people
 * permissions: filtering by a person or team you can't see is refused, and workload
 * lists only people you may see.
 */
export const POST = route({ usage: "analytics_query_run", auth: "member", perm: "dashboard.view", body: queryBody }, async ({ db, body }) => {
  const flow = (FLOW_KINDS as readonly string[]).includes(body.kind);
  const data = flow
    ? must(await db.rpc("analytics_flow", { p_kind: body.kind, ...filterArgs(body.filter), p_limit: body.limit, p_group: body.group }))
    : must(await db.rpc("analytics_query", { p_kind: body.kind, ...filterArgs(body.filter), p_limit: body.limit }));
  return { kind: body.kind, data };
});

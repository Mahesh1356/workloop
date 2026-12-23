import { route, must } from "@/lib/api/route";
import { filters, rangeArgs } from "../_lib";

/** Personal view for members: own workload, throughput and overdue tickets in one call. */
export const GET = route({ auth: "member", perm: "dashboard.view", query: filters.pick({ from: true, to: true }) }, async ({ db, query }) => {
  return must(await db.rpc("dashboard_me", rangeArgs(query)));
});

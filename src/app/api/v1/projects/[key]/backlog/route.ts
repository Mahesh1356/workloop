import { route } from "@/lib/api/route";
import { keyParams, rpcData } from "../../../sprints/_lib/planning";

/** Planned/active sprints with their ranked items and point totals, then the ranked backlog. */
export const GET = route({ params: keyParams }, async ({ db, params }) =>
  rpcData(await db.rpc("planning_backlog", { p_key: params.key }), "Project not found"),
);

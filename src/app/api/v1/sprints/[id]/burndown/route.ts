import { route } from "@/lib/api/route";
import { idParams, rpcData } from "../../_lib/planning";

/** Burndown (refreshes today's snapshot first), ideal line, totals and velocity of the last 6 closed sprints. */
export const GET = route({ params: idParams }, async ({ db, params }) =>
  rpcData(await db.rpc("planning_burndown", { p_sprint: params.id }), "Sprint not found"),
);

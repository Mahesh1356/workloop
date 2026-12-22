import { route } from "@/lib/api/route";
import { keyParams, loadProject, rpcData } from "../../../sprints/_lib/planning";

/** Epics with roll-up progress of their children (counts and points), computed in SQL. */
export const GET = route({ params: keyParams }, async ({ db, params }) => {
  const project = await loadProject(db, params.key);
  const epics = rpcData(await db.rpc("planning_epics", { p_project: project.id }));
  return { project, epics };
});

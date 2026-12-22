import { route, must } from "@/lib/api/route";
import { keyParams, resolveProject } from "../../_lib/project";

/** Overview numbers: summary counts, status breakdown, active sprint, milestones, workload. All computed in Postgres. */
export const GET = route({ params: keyParams }, async ({ db, params }) => {
  const ref = await resolveProject(db, params.key);
  const overview = must(await db.rpc("project_overview", { p_project: ref.id }));
  return overview;
});

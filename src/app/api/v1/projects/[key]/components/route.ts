import { route, must } from "@/lib/api/route";
import { listCreate, componentSpec } from "../../_lib/config";
import { keyParams, resolveProject } from "../../_lib/project";

/** The project's components with their lead, default assignee and ticket counts (total and done). */
export const GET = route({ params: keyParams }, async ({ db, params }) => {
  const ref = await resolveProject(db, params.key);
  return { my_role: ref.my_role, items: must(await db.rpc("project_component_list", { p_project: ref.id })) };
});

/** Add a component (project admins): name, description, lead_id, default_assignee_id. */
export const { POST } = listCreate(componentSpec);

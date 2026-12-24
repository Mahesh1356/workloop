import { route } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";
import { keyParam, resolveProject } from "@/app/api/v1/items/_lib/items";

/** Forms that made tickets in this project, with how many (the Form filter's choices). */
export const GET = route({ params: keyParam }, async ({ db, params }) => {
  const project = await resolveProject(db, params.key);
  const r = await db.rpc("project_forms", { p_project: project.id });
  if (r.error) throw fromDbError(r.error);
  return { forms: r.data ?? [] };
});

import { route, must } from "@/lib/api/route";
import { keyParams } from "@/app/api/v1/projects/_lib/project";

/**
 * Read-only client view of one project: only safe fields (names, titles, types, dates, counts),
 * built in SQL (portal_project). 404 when the portal is off or the caller can't view the project.
 */
export const GET = route({ params: keyParams }, async ({ db, params }) => {
  return must(await db.rpc("portal_project", { p_key: params.key }), "Portal not found");
});

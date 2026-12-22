import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, conflict } from "@/lib/api/errors";
import { keyParams, projectKey, resolveProject } from "../../_lib/project";

const body = z.object({ key: projectKey });

/** Change the ticket key. The old key keeps working as an alias (links and WL-12 style references). */
export const POST = route({ params: keyParams, body }, async ({ db, params, body }) => {
  const ref = await resolveProject(db, params.key, "admin");
  if (ref.key === body.key) return { project: { id: ref.id, key: ref.key }, old_key: ref.key };
  const { data, error } = await db.rpc("change_project_key", { p_project: ref.id, p_key: body.key });
  if (error) {
    if (error.code === "23505") throw conflict(`The key ${body.key} is already used by another project`);
    throw error;
  }
  if (!data) throw new ApiError("forbidden", "Only project admins can do this");
  return { project: data, old_key: ref.key };
});

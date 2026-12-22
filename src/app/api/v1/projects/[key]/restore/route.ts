import { route, must } from "@/lib/api/route";
import { keyParams, resolveProject } from "../../_lib/project";

/** Restore from trash if trashed, otherwise un-archive (project admins). */
export const POST = route({ params: keyParams }, async ({ db, params }) => {
  const ref = await resolveProject(db, params.key, "admin");
  const patch = ref.deleted_at ? { deleted_at: null } : { archived_at: null };
  const project = must(
    await db.from("projects").update(patch).eq("id", ref.id).select("id,key,archived_at,deleted_at,version").maybeSingle(),
  );
  return { project };
});

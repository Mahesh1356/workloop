import { route, must } from "@/lib/api/route";
import { keyParams, resolveProject } from "../../_lib/project";

/** Archive: hidden from the sidebar and lists, still readable (project admins). */
export const POST = route({ usage: "project_archived", params: keyParams }, async ({ db, params }) => {
  const ref = await resolveProject(db, params.key, "admin");
  if (ref.archived_at) return { project: { id: ref.id, archived_at: ref.archived_at } };
  const project = must(
    await db.from("projects").update({ archived_at: new Date().toISOString() }).eq("id", ref.id).select("id,key,archived_at,version").maybeSingle(),
  );
  return { project };
});

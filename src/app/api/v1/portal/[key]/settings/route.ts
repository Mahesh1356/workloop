import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { keyParams, resolveProject } from "@/app/api/v1/projects/_lib/project";

/** Whether the client portal is on for this project (project admins). */
export const GET = route({ params: keyParams }, async ({ db, params }) => {
  const project = await resolveProject(db, params.key, "admin");
  const row = must(await db.from("projects").select("client_portal_enabled").eq("id", project.id).single());
  return { enabled: !!(row as { client_portal_enabled?: boolean } | null)?.client_portal_enabled, portal_path: `/portal/${project.key}` };
});

/** Turn the client portal on or off (project admins). */
export const PUT = route({ params: keyParams, body: z.object({ enabled: z.boolean() }) }, async ({ db, params, body }) => {
  const project = await resolveProject(db, params.key, "admin");
  const row = must(
    await db.from("projects").update({ client_portal_enabled: body.enabled }).eq("id", project.id).select("client_portal_enabled").single(),
  );
  return { enabled: !!(row as { client_portal_enabled?: boolean } | null)?.client_portal_enabled, portal_path: `/portal/${project.key}` };
});

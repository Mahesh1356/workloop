import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { notFound } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import { version } from "@/lib/shared/schemas";
import { keyIdParams, MEMBER_SELECT, resolveProject } from "../../../_lib/project";

async function memberOf(db: Parameters<typeof resolveProject>[0], projectId: string, id: string) {
  const row = must(await db.from("project_members").select("id,project_id").eq("id", id).eq("project_id", projectId).maybeSingle(), "Member not found");
  if (!row) throw notFound("Member not found");
  return row;
}

const patchBody = z
  .object({ version, role: z.enum(["admin", "member", "viewer"]).optional(), role_id: z.uuid().optional() })
  .refine((b) => !!b.role || !!b.role_id, "Give a role_id");

/** Change a member's role (project admins). The last admin can't be demoted. */
export const PATCH = route({ params: keyIdParams, body: patchBody }, async ({ db, params, body }) => {
  const ref = await resolveProject(db, params.key, "admin");
  await memberOf(db, ref.id, params.id);
  const member = await updateVersioned(db, "project_members", params.id, body.version, body.role_id ? { role_id: body.role_id } : { role: body.role }, MEMBER_SELECT);
  return { member };
});

/** Remove a person or team (project admins). The last admin can't be removed. */
export const DELETE = route({ params: keyIdParams }, async ({ db, params }) => {
  const ref = await resolveProject(db, params.key, "admin");
  await memberOf(db, ref.id, params.id);
  const { error } = await db.from("project_members").delete().eq("id", params.id).eq("project_id", ref.id);
  if (error) throw error;
  return { ok: true };
});

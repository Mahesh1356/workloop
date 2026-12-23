import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { ApiError, notFound } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import { version } from "@/lib/shared/schemas";
import { hexColor, iconName, keyParams, pointScale, resolveProject } from "../_lib/project";

/** Project + my role + statuses, types, labels, custom fields and members, in one SQL call. */
export const GET = route({ params: keyParams }, async ({ db, params }) => {
  const detail = must(await db.rpc("project_detail", { p_key: params.key }), "Project not found") as { my_role: string | null } | null;
  if (!detail || !detail.my_role) throw notFound("Project not found");
  const d = detail as unknown as { project: { id: string }; members?: { id: string }[] };
  const [{ data: perms }, { data: roleRows }] = await Promise.all([
    db.rpc("my_project_permissions", { p_project: d.project.id }),
    db.from("project_members").select("id,role_id").eq("project_id", d.project.id),
  ]);
  const roleOf = new Map((roleRows ?? []).map((r) => [r.id, r.role_id]));
  const members = (d.members ?? []).map((m) => ({ ...m, role_id: roleOf.get(m.id) ?? null }));
  return { ...detail, members, my_permissions: perms ?? [] };
});

const patchBody = z
  .object({
    version,
    name: z.string().trim().min(1, "Enter a name").max(120).optional(),
    description: z.string().trim().max(5000).nullable().optional(),
    icon: iconName.nullable().optional(),
    color: hexColor.nullable().optional(),
    lead_id: z.uuid().nullable().optional(),
    visibility: z.enum(["private", "workspace"]).optional(),
    method: z.enum(["scrum", "kanban"]).optional(),
    estimate_type: z.enum(["points", "none"]).optional(),
    point_scale: pointScale.optional(),
    sprint_days: z.number().int().min(1).max(60).optional(),
  })
  .strict();

/** Update settings (project admins). Sends the version it started from; 409 on conflict. */
export const PATCH = route({ params: keyParams, body: patchBody }, async ({ db, params, body }) => {
  const ref = await resolveProject(db, params.key, "admin");
  const { version: v, ...rest } = body;
  if (rest.point_scale) rest.point_scale = [...rest.point_scale].sort((a, b) => a - b);
  if (Object.keys(rest).length === 0) throw new ApiError("bad_request", "Nothing to change");
  const project = await updateVersioned(db, "projects", ref.id, v, rest);
  return { project };
});

/** Move to trash (project admins). Restore with POST .../restore within 30 days. */
export const DELETE = route({ params: keyParams }, async ({ db, params }) => {
  const ref = await resolveProject(db, params.key, "admin");
  if (ref.deleted_at) return { project: { id: ref.id, deleted_at: ref.deleted_at } };
  const project = must(
    await db.from("projects").update({ deleted_at: new Date().toISOString() }).eq("id", ref.id).select("id,key,deleted_at,version").maybeSingle(),
  );
  return { project };
});

import { z } from "zod";
import { NextResponse } from "next/server";
import { route, must } from "@/lib/api/route";
import { ApiError, conflict, fromDbError } from "@/lib/api/errors";
import { ALLOWED, PROJECT_PERMISSIONS, ROLE_SELECT, WORKSPACE_PERMISSIONS } from "@/lib/shared/permissions";

/**
 * Workspace and project roles, with the permission catalog. Everyone signed in can
 * read them (project admins pick roles for members); usage counts come only for
 * people who can manage roles.
 */
export const GET = route({}, async ({ db }) => {
  const [roles, perms] = await Promise.all([
    db.from("roles").select(ROLE_SELECT).order("scope").order("position").order("name"),
    db.rpc("my_permissions"),
  ]);
  const list = must(roles);
  let usage: Record<string, { people: number; members: number; invites: number }> | null = null;
  if ((perms.data ?? []).includes("people.manage")) {
    const rows = must(await db.rpc("roles_usage"));
    usage = Object.fromEntries((rows ?? []).map((r) => [r.role_id, { people: r.people, members: r.members, invites: r.invites }]));
  }
  return { roles: list, usage, catalog: { workspace: WORKSPACE_PERMISSIONS, project: PROJECT_PERMISSIONS, allowed: ALLOWED } };
});

export const roleBody = z.object({
  name: z.string().trim().min(1, "Enter a name").max(60),
  description: z.string().trim().max(300).default(""),
  base: z.string().min(1).max(20),
  permissions: z.array(z.string().max(40)).max(40).default([]),
});

/** Create a custom role (people who can manage roles). Permissions must fit the access level. */
export const POST = route(
  { usage: "role_created", auth: "member", body: roleBody.extend({ scope: z.enum(["workspace", "project"]) }) },
  async ({ db, body }) => {
    if (body.scope === "workspace" && !["admin", "member", "guest"].includes(body.base)) throw new ApiError("bad_request", "Pick Admin, Member or Guest as the access level");
    if (body.scope === "project" && !["admin", "member", "viewer"].includes(body.base)) throw new ApiError("bad_request", "Pick Admin, Member or Viewer as the access level");
    const { data, error } = await db.from("roles").insert({ ...body, position: 100 }).select(ROLE_SELECT).single();
    if (error) {
      if (error.code === "23505") throw conflict("A role with this name already exists");
      if (error.code === "42501") throw new ApiError("forbidden", "Your role doesn't allow managing roles");
      throw fromDbError(error);
    }
    return NextResponse.json({ role: data }, { status: 201 });
  },
);

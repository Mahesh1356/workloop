import { z } from "zod";
import { NextResponse } from "next/server";
import { route, must } from "@/lib/api/route";
import { ApiError, conflict } from "@/lib/api/errors";
import { keyParams, MEMBER_SELECT, resolveProject } from "../../_lib/project";

/** People and teams added to the project, with their project role. */
export const GET = route({ params: keyParams }, async ({ db, params }) => {
  const ref = await resolveProject(db, params.key);
  const members = must(await db.from("project_members").select(MEMBER_SELECT).eq("project_id", ref.id).order("created_at"));
  return { members };
});

const addBody = z
  .object({
    user_id: z.uuid().optional(),
    team_id: z.uuid().optional(),
    role: z.enum(["admin", "member", "viewer"]).default("member"),
    /** A project role (default or custom); wins over `role`. */
    role_id: z.uuid().optional(),
  })
  .refine((b) => !!b.user_id !== !!b.team_id, "Give a user_id or a team_id");

/** Add a person or a team (project admins). */
export const POST = route({ params: keyParams, body: addBody }, async ({ db, params, body }) => {
  const ref = await resolveProject(db, params.key, "admin");
  const { data, error } = await db
    .from("project_members")
    .insert({ project_id: ref.id, user_id: body.user_id ?? null, team_id: body.team_id ?? null, role: body.role, ...(body.role_id ? { role_id: body.role_id } : {}) })
    .select(MEMBER_SELECT)
    .single();
  if (error) {
    if (error.code === "23505") throw conflict(body.user_id ? "This person is already in the project" : "This team is already in the project");
    if (error.code === "23503") throw new ApiError("bad_request", body.user_id ? "That person does not exist" : "That team does not exist");
    throw error;
  }
  return NextResponse.json({ member: data }, { status: 201 });
});

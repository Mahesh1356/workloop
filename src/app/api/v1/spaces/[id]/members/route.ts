import { z } from "zod";
import { NextResponse } from "next/server";
import { route, must } from "@/lib/api/route";
import { ApiError, conflict } from "@/lib/api/errors";
import { MEMBER_SELECT, requireSpaceRole, spaceParams, spaceRole } from "../../_lib/spaces";

/** People and teams added to the space. */
export const GET = route({ params: spaceParams }, async ({ db, params }) => {
  await requireSpaceRole(db, params.id);
  const members = must(await db.from("space_members").select(MEMBER_SELECT).eq("space_id", params.id).order("created_at"));
  return { members };
});

const addBody = z
  .object({ user_id: z.uuid().optional(), team_id: z.uuid().optional(), role: spaceRole.default("member") })
  .refine((b) => !!b.user_id !== !!b.team_id, "Give a user_id or a team_id");

/** Add a person (guests included) or a team (space admins). */
export const POST = route({ params: spaceParams, body: addBody }, async ({ db, params, body }) => {
  await requireSpaceRole(db, params.id, "admin");
  const { data, error } = await db
    .from("space_members")
    .insert({ space_id: params.id, user_id: body.user_id ?? null, team_id: body.team_id ?? null, role: body.role })
    .select(MEMBER_SELECT)
    .single();
  if (error) {
    if (error.code === "23505") throw conflict(body.user_id ? "This person is already in the space" : "This team is already in the space");
    if (error.code === "23503") throw new ApiError("bad_request", body.user_id ? "That person does not exist" : "That team does not exist");
    throw error;
  }
  return NextResponse.json({ member: data }, { status: 201 });
});

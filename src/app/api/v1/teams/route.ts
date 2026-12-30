import { z } from "zod";
import { NextResponse } from "next/server";
import { route, must } from "@/lib/api/route";
import { conflict } from "@/lib/api/errors";

/** Teams with their members (anyone who isn't a guest can see teams). */
export const GET = route({ auth: "member" }, async ({ db }) => {
  const teams = must(await db.rpc("teams_overview"));
  return { teams };
});

const teamBody = z.object({
  name: z.string().trim().min(1, "Enter a name").max(80),
  description: z.string().trim().max(500).nullish(),
});

/** Create a team (admins). */
export const POST = route({ usage: "team_created", auth: "admin", body: teamBody.extend({ user_ids: z.array(z.uuid()).max(200).default([]) }) }, async ({ db, body }) => {
  const { data: team, error } = await db.from("teams").insert({ name: body.name, description: body.description ?? null }).select("id,name,description,version,created_at").single();
  if (error) {
    if (error.code === "23505") throw conflict("A team with that name already exists");
    throw error;
  }
  if (body.user_ids.length) {
    const { error: mErr } = await db.from("team_members").insert([...new Set(body.user_ids)].map((user_id) => ({ team_id: team.id, user_id })));
    if (mErr) throw mErr;
  }
  return NextResponse.json({ team }, { status: 201 });
});

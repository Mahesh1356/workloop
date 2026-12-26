import { z } from "zod";
import { route } from "@/lib/api/route";
import { notFound } from "@/lib/api/errors";

const params = z.object({ id: z.uuid(), userId: z.uuid() });

/**
 * Make someone a lead of the team, or not (admins). Leads can see the numbers of the
 * people in their team when their role has "See people analytics: teams they lead".
 */
export const PATCH = route({ auth: "admin", params, body: z.object({ is_lead: z.boolean() }) }, async ({ db, params, body }) => {
  const { data, error } = await db
    .from("team_members")
    .update({ is_lead: body.is_lead })
    .eq("team_id", params.id)
    .eq("user_id", params.userId)
    .select("team_id,user_id,is_lead")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw notFound("That person isn't in this team");
  return { member: data };
});

/** Remove a person from a team (admins). */
export const DELETE = route({ auth: "admin", params }, async ({ db, params }) => {
  const { error } = await db.from("team_members").delete().eq("team_id", params.id).eq("user_id", params.userId);
  if (error) throw error;
  return { ok: true };
});

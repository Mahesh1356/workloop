import { z } from "zod";
import { route } from "@/lib/api/route";

/** Remove a person from a team (admins). */
export const DELETE = route({ auth: "admin", params: z.object({ id: z.uuid(), userId: z.uuid() }) }, async ({ db, params }) => {
  const { error } = await db.from("team_members").delete().eq("team_id", params.id).eq("user_id", params.userId);
  if (error) throw error;
  return { ok: true };
});

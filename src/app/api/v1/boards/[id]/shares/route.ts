import { z } from "zod";
import { route } from "@/lib/api/route";
import { sharesBody } from "../../_lib";

const params = z.object({ id: z.uuid() });

/** Who my board is shared with (replaces the list). They see it read-only, with only the tickets they may see. */
export const PUT = route({ auth: "member", params, body: sharesBody }, async ({ db, params, body }) => {
  const { data, error } = await db.rpc("board_set_shares", { p_id: params.id, p_everyone: body.everyone, p_teams: body.teams, p_users: body.people });
  if (error) throw error;
  return { shares: data };
});

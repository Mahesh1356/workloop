import { z } from "zod";
import { route } from "@/lib/api/route";
import { sharesBody } from "../../_lib";

const params = z.object({ id: z.uuid() });

/**
 * Who my dashboard is shared with (replaces the list). People need only See the dashboard;
 * teams and everyone need Share dashboards. They open it read-only and can copy it.
 */
export const PUT = route({ usage: "dashboard_shared", auth: "member", perm: "dashboard.view", params, body: sharesBody }, async ({ db, params, body }) => {
  const { data, error } = await db.rpc("dashboard_set_shares", { p_id: params.id, p_everyone: body.everyone, p_teams: body.teams, p_users: body.people });
  if (error) throw error;
  return { shares: data };
});

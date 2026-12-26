import { z } from "zod";
import { route } from "@/lib/api/route";

/**
 * Admins: the dashboard people start from the first time they open the dashboard. It has to
 * be shared with everyone. `id: null` goes back to the built-in widgets.
 */
export const PUT = route({ auth: "admin", body: z.object({ id: z.uuid().nullable() }) }, async ({ db, body }) => {
  const { error } = await db.rpc("dashboard_set_default", { p_id: body.id });
  if (error) throw error;
  return { default_id: body.id };
});

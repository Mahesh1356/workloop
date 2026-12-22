import { z } from "zod";
import { route, must } from "@/lib/api/route";

/** Generate a new webhook secret (shown once). The old one stops working at once. */
export const POST = route({ params: z.object({ id: z.uuid() }) }, async ({ db, params }) => {
  const secret = must(await db.rpc("github_rotate_secret", { p_connection: params.id }));
  return { secret };
});

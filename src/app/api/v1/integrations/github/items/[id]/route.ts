import { z } from "zod";
import { route, must } from "@/lib/api/route";

/** Commits, pull requests and branches linked to a ticket (anyone who can view the ticket). */
export const GET = route({ params: z.object({ id: z.uuid() }) }, async ({ db, params }) => {
  const refs = must(await db.rpc("item_git_refs_list", { p_item: params.id }), "Ticket not found");
  return { refs };
});

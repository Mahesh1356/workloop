import { z } from "zod";
import { route } from "@/lib/api/route";
import { fromDbError, notFound } from "@/lib/api/errors";

/** Unlink a wrongly matched commit/PR/branch (people who can edit the ticket). */
export const DELETE = route({ params: z.object({ id: z.uuid() }) }, async ({ db, params }) => {
  const { data, error } = await db.from("item_git_refs").delete().eq("id", params.id).select("id");
  if (error) throw fromDbError(error);
  if (!data?.length) throw notFound("Link not found");
  return { ok: true };
});

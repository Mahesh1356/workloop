import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";

/** Remove time off (your own, or anyone's with "Manage people and roles"). */
export const DELETE = route({ params: z.object({ id: z.uuid() }) }, async ({ db, params }) => {
  const rows = must(await db.from("time_off").delete().eq("id", params.id).select("id"));
  if (!rows.length) throw new ApiError("not_found", "Time off not found, or you can't remove it");
  return { ok: true };
});

import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, forbidden } from "@/lib/api/errors";

/** Remove a factor (needs a completed two-step check, and is refused when the workspace requires it). */
export const DELETE = route({ params: z.object({ factorId: z.string().min(1) }) }, async ({ db, params }) => {
  const { data: s } = await db.from("workspace_settings").select("require_mfa").eq("id", 1).maybeSingle();
  if (s?.require_mfa) throw forbidden("Your workspace requires two-step sign-in");
  const { error } = await db.auth.mfa.unenroll({ factorId: params.factorId });
  if (error) throw new ApiError("bad_request", error.message);
  return { ok: true };
});

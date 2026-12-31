import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { signInSchema } from "@/lib/shared/schemas";

/** Email + password. Limited to 5 tries per 15 minutes per IP and per email. */
export const POST = route({ usage: "sign_in", auth: "public", body: signInSchema, limit: "signin" }, async ({ body, db }) => {
  await checkRateLimit(db, "signin", `email:${body.email}`);
  const { data, error } = await db.auth.signInWithPassword({ email: body.email, password: body.password });
  if (error || !data.session) throw new ApiError("unauthorized", "Wrong email or password");
  const { data: profile } = await db.from("profiles").select("deactivated_at").eq("user_id", data.user.id).maybeSingle();
  if (!profile || profile.deactivated_at) {
    await db.auth.signOut();
    throw new ApiError("forbidden", "This account doesn't have access to the workspace");
  }
  const { data: aal } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
  return { ok: true, mfaRequired: aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2" };
});

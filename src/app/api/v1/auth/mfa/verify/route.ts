import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { mfaVerifySchema } from "@/lib/shared/schemas";

/** Verify a 6-digit code: finishes enrollment or completes a two-step sign-in. 5 tries per 5 minutes. */
export const POST = route({ allowAal1: true, body: mfaVerifySchema }, async ({ db, body, user }) => {
  await checkRateLimit(db, "mfa", user.id);
  const { data, error } = await db.auth.mfa.challengeAndVerify({ factorId: body.factorId, code: body.code });
  if (error || !data) throw new ApiError("bad_request", "That code didn't work. Check the time on your phone and try again.");
  return { ok: true };
});

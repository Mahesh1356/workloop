import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { tokensOf } from "@/lib/server/app-auth";

const body = z.object({
  code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code"),
  /** Optional: the authenticator to check (sign-in answers it as factorId). */
  factorId: z.string().min(1).max(64).optional(),
});

/**
 * The phone app's two-step check: send the 6-digit code with the access token
 * from sign-in. Answers a new token pair that has passed the two-step check
 * (use it from now on; the old pair stops being enough). Also finishes setting
 * up an authenticator started with POST /auth/mfa. 5 tries per 5 minutes.
 */
export const POST = route({ allowAal1: true, body }, async ({ db, body, user, appSession }) => {
  if (!appSession) throw new ApiError("bad_request", "This is for the phone app. The web uses /auth/mfa/verify.");
  await checkRateLimit(db, "mfa", user.id);
  let factorId = body.factorId;
  if (!factorId) {
    const { data } = await db.auth.mfa.listFactors();
    const all = (data?.all ?? []).filter((f) => f.factor_type === "totp");
    factorId = (all.find((f) => f.status === "verified") ?? all.find((f) => f.status === "unverified"))?.id;
    if (!factorId) throw new ApiError("bad_request", "Two-step sign-in isn't set up for this account");
  }
  const { data, error } = await db.auth.mfa.challengeAndVerify({ factorId, code: body.code });
  if (error || !data) throw new ApiError("bad_request", "That code didn't work. Check the time on your phone and try again.");
  return { ...tokensOf(data as unknown as { access_token: string; refresh_token: string; expires_at?: number; expires_in: number }), device: { id: appSession.id } };
});

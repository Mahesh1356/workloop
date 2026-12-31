import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { createAnonClient, createServiceClient } from "@/lib/server/supabase";
import { hashRecoveryCode, makeRecoveryCodes } from "@/lib/server/recovery-codes";

/** How many of my recovery codes are left, and when they were made (WL-74). */
export const GET = route({}, async ({ user }) => {
  const { data, error } = await createServiceClient()
    .from("recovery_codes")
    .select("created_at, used_at")
    .eq("user_id", user.id);
  if (error) throw new ApiError("internal", "Couldn't load your recovery codes");
  const rows = data ?? [];
  return {
    total: rows.length,
    remaining: rows.filter((r) => !r.used_at).length,
    createdAt: rows.reduce<string | null>((a, r) => (a && a > r.created_at ? a : r.created_at), null),
  };
});

const body = z.object({ password: z.string().min(1).max(128) });

/**
 * Make a new set of 10 recovery codes; old codes stop working. Needs my current
 * password (same limits as sign-in), so someone using a forgotten-open session
 * can't make codes for themselves. The codes are shown once and never again.
 */
export const POST = route({ body }, async ({ user, body }) => {
  const service = createServiceClient();
  await checkRateLimit(service, "signin", `password:${user.id}`);
  const check = createAnonClient();
  const { error: authErr } = await check.auth.signInWithPassword({ email: user.email, password: body.password });
  if (authErr) throw new ApiError("bad_request", "Your current password is not correct");
  await check.auth.signOut({ scope: "local" }).catch(() => {});
  const codes = makeRecoveryCodes();
  const { error } = await service.rpc("recovery_codes_replace", { p_user: user.id, p_hashes: codes.map(hashRecoveryCode) });
  if (error) throw new ApiError("internal", "Couldn't make recovery codes. Try again.");
  return { codes };
});

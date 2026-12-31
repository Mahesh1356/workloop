import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { createAnonClient, createServiceClient } from "@/lib/server/supabase";
import { hashRecoveryCode, normaliseRecoveryCode } from "@/lib/server/recovery-codes";
import { email, password } from "@/lib/shared/schemas";

const body = z.object({ email, code: z.string().min(1).max(40), password });

const NO_MATCH = "That email and recovery code don't match. Check the code, or ask a workspace admin for help.";

/**
 * Forgot password: set a new password with one of my recovery codes (WL-74).
 * The same answer for an unknown email, a wrong or used code and a turned-off
 * account, so nobody can find out who has an account. The new password must differ
 * from the old one. Limited to 5 tries per 15
 * minutes per address and per email. Each code works once; afterwards every phone,
 * AI app, access token and web session of that person is signed out. Two-step
 * sign-in still applies at the next sign-in.
 */
export const POST = route({ auth: "public", body, limit: "recover" }, async ({ body }) => {
  const service = createServiceClient();
  await checkRateLimit(service, "recover", `email:${body.email}`);
  const code = normaliseRecoveryCode(body.code);
  if (!code) throw new ApiError("bad_request", NO_MATCH);

  const { data: person } = await service.from("profiles").select("user_id, deactivated_at").eq("email", body.email).maybeSingle();
  if (!person || person.deactivated_at) throw new ApiError("bad_request", NO_MATCH);

  // Use the code: one statement, so two tries with the same code can't both win.
  const hash = hashRecoveryCode(code);
  const { data: used } = await service
    .from("recovery_codes")
    .update({ used_at: new Date().toISOString() })
    .eq("user_id", person.user_id)
    .eq("code_hash", hash)
    .is("used_at", null)
    .select("id");
  if (!used?.length) throw new ApiError("bad_request", NO_MATCH);

  // The password wasn't changed, so the code stays usable.
  const giveBack = () => service.from("recovery_codes").update({ used_at: null }).eq("id", used[0]!.id);

  // Not the old password again (same rule as changing it in Profile): if it leaked, keeping it
  // would leave the account open. Checked only after a valid code, so it tells nobody else anything.
  const check = createAnonClient();
  const { error: same } = await check.auth.signInWithPassword({ email: body.email, password: body.password });
  if (!same) {
    await check.auth.signOut({ scope: "local" }).catch(() => {});
    await giveBack();
    throw new ApiError("bad_request", "Choose a new password that is different from your old one.");
  }

  const { error } = await service.auth.admin.updateUserById(person.user_id, { password: body.password });
  if (error) {
    await giveBack();
    throw new ApiError("bad_request", "That password can't be used. Choose a longer or less common one.");
  }

  const { data: ended, error: revokeErr } = await service.rpc("recovery_revoke_access", { p_user: person.user_id });
  if (revokeErr) console.error("[recover] signing out everywhere failed", revokeErr.message);
  const { count } = await service
    .from("recovery_codes")
    .select("id", { count: "exact", head: true })
    .eq("user_id", person.user_id)
    .is("used_at", null);
  return { ok: true, codesLeft: count ?? 0, signedOut: ended ?? null };
});

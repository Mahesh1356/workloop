import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { createAnonClient } from "@/lib/server/supabase";
import { password } from "@/lib/shared/schemas";

const body = z.object({ current: z.string().min(1).max(128), password });

/**
 * Change my password. The current password is checked first (same limits as
 * sign-in). Phones signed in with the old password are signed out (all but the
 * phone making the change, when it comes from the app), AI apps that signed
 * in with Workloop are disconnected, and personal access tokens are revoked:
 * a leaked token must not survive the password change made because of it (WL-66).
 */
export const POST = route({ body }, async ({ db, body, user, appSession }) => {
  await checkRateLimit(db, "signin", `password:${user.id}`);
  if (body.current === body.password) throw new ApiError("bad_request", "Choose a new password that is different from the current one");
  const check = createAnonClient();
  const { error: authErr } = await check.auth.signInWithPassword({ email: user.email, password: body.current });
  if (authErr) throw new ApiError("bad_request", "Your current password is not correct");
  await check.auth.signOut({ scope: "local" }).catch(() => {});
  const { error } = await db.auth.updateUser({ password: body.password });
  if (error) throw new ApiError("bad_request", error.message);
  const { data: phones } = await db.rpc("app_sessions_revoke_mine", { p_reason: "password_changed", p_except: appSession?.id });
  // AI apps that signed in with the old password are disconnected too.
  const { data: apps } = await db.rpc("oauth_grants_revoke_mine", { p_reason: "password_changed" });
  const { data: tokens } = await db
    .from("personal_access_tokens")
    .update({ revoked_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .is("revoked_at", null)
    .select("id");
  return { ok: true, phonesSignedOut: phones ?? 0, appsDisconnected: apps ?? 0, tokensRevoked: tokens?.length ?? 0 };
});

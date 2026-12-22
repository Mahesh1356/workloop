import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { env } from "@/lib/server/env";
import { signNotifToken } from "@/lib/server/tokens";
import { normalizePrefs } from "@/lib/shared/notification-prefs";

/**
 * A 10-minute Realtime pass for the caller's private notification topic
 * "user:<id>". It cannot read tables (wl_kind tokens are refused by RLS).
 * Also returns the caller's notification preferences for the live toast.
 */
export const POST = route({}, async ({ db, user }) => {
  if (!env.supabaseJwtSecret) throw new ApiError("setup_required", "Live notifications are not set up (SUPABASE_JWT_SECRET is missing)");
  const [{ token, expiresAt }, { data: profile }] = await Promise.all([
    signNotifToken(user.id),
    db.from("profiles").select("notification_prefs").eq("user_id", user.id).maybeSingle(),
  ]);
  return {
    token,
    expiresAt,
    topic: `user:${user.id}`,
    userId: user.id,
    supabaseUrl: env.supabaseUrl,
    publishableKey: env.supabaseKey,
    prefs: normalizePrefs(profile?.notification_prefs),
  };
});

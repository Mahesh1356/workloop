import { route } from "@/lib/api/route";

/**
 * Sign out on every device, including this one: every browser, every phone with
 * the Workloop app and every AI app that signed in with Workloop. Personal access
 * tokens stay (revoke those one by one in Profile).
 */
export const POST = route({ allowAal1: true }, async ({ db }) => {
  await db.rpc("app_sessions_revoke_mine", { p_reason: "sign_out_everywhere" });
  await db.rpc("oauth_grants_revoke_mine", { p_reason: "sign_out_everywhere" });
  await db.auth.signOut({ scope: "global" });
  return { ok: true };
});

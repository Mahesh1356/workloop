import { route } from "@/lib/api/route";

/** Sign out on every device, including this one: every browser and every phone with the Workloop app. */
export const POST = route({ allowAal1: true }, async ({ db }) => {
  await db.rpc("app_sessions_revoke_mine", { p_reason: "sign_out_everywhere" });
  await db.auth.signOut({ scope: "global" });
  return { ok: true };
});

import { route } from "@/lib/api/route";

/** Sign out here. From the phone app (bearer token), this also removes the phone from Profile › Signed-in phones. */
export const POST = route({ auth: "optional", allowAal1: true }, async ({ db, query, appSession, service }) => {
  void query;
  if (appSession) await service().rpc("app_session_revoke_internal", { p_id: appSession.id, p_reason: "signed_out" });
  await db.auth.signOut({ scope: "local" });
  return { ok: true };
});

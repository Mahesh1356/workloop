import { route } from "@/lib/api/route";
import { revoke } from "@/lib/server/calendar/providers";
import { removeConnection } from "@/lib/server/calendar/store";
import { providerParams } from "../../_lib";

/** Disconnect my Google or Microsoft account. Meetings already made stay. */
export const DELETE = route({ auth: "member", params: providerParams }, async ({ user, params: { provider } }) => {
  const tokens = await removeConnection(user.id, provider);
  if (tokens) await revoke(provider, tokens);
  return { ok: true };
});

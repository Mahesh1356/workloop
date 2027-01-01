import { after } from "next/server";
import { route } from "@/lib/api/route";
import { revoke } from "@/lib/server/calendar/providers";
import { accessToken, removeConnection } from "@/lib/server/calendar/store";
import { stopSync, syncMember } from "@/lib/server/calendar/sync";
import { isCalendarProvider } from "@/lib/shared/meetings";
import { providerParams } from "../../_lib";

/** Disconnect my Google, Microsoft or Zoom account. Meetings already made stay; my synced calendar goes. */
export const DELETE = route({ auth: "member", params: providerParams }, async ({ user, params: { provider } }) => {
  if (isCalendarProvider(provider)) {
    // Stop the pings while the sign-in still works; company-wide access may still show my calendar.
    const token = await accessToken(user.id, provider).catch(() => null);
    await stopSync(user.id, provider, token).catch((e) => console.error("[calendar] stop sync failed", e));
  }
  const tokens = await removeConnection(user.id, provider);
  if (tokens) await revoke(provider, tokens);
  if (isCalendarProvider(provider)) after(() => syncMember(user.id, provider, { force: true }).catch((e) => console.error("[calendar] resync failed", e)));
  return { ok: true };
});

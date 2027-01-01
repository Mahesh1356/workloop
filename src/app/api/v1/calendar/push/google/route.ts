import { after } from "next/server";
import { route } from "@/lib/api/route";
import { channelOwner, syncMember } from "@/lib/server/calendar/sync";

/**
 * Google Calendar's change ping (a push channel made by the sync). Nothing in the ping is
 * trusted: it only starts a sync of the calendar whose channel and secret it names. Answered
 * at once; the sync runs afterwards, because Google gives up on slow answers.
 */
export const POST = route({ auth: "public" }, async ({ req }) => {
  const channel = req.headers.get("x-goog-channel-id") ?? "";
  const secret = req.headers.get("x-goog-channel-token") ?? "";
  const state = req.headers.get("x-goog-resource-state");
  const owner = await channelOwner("google", channel, secret);
  // "sync" is Google saying the channel works; nothing changed yet.
  if (owner && state !== "sync") after(() => syncMember(owner, "google").catch((e) => console.error("[calendar] google ping sync failed", e)));
  return new Response(null, { status: 204 });
});

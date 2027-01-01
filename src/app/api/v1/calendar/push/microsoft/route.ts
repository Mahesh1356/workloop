import { after } from "next/server";
import { route } from "@/lib/api/route";
import { channelOwner, syncMember } from "@/lib/server/calendar/sync";

type Ping = { value?: { subscriptionId?: unknown; clientState?: unknown }[] };

/**
 * Microsoft Graph's change notifications for a subscription made by the sync. When a
 * subscription is made, Graph first checks this address with a validationToken, which is sent
 * back as plain text. A ping only starts a sync of the calendar whose subscription and secret
 * (clientState) it names; the sync runs after the answer.
 */
export const POST = route({ auth: "public" }, async ({ req }) => {
  const token = req.nextUrl.searchParams.get("validationToken");
  if (token !== null) return new Response(token.slice(0, 1000), { status: 200, headers: { "Content-Type": "text/plain" } });
  const text = await req.text().catch(() => "");
  let ping: Ping = {};
  try {
    if (text.length <= 200_000) ping = JSON.parse(text) as Ping;
  } catch {
    ping = {};
  }
  const owners = new Set<string>();
  for (const n of (ping.value ?? []).slice(0, 100)) {
    if (typeof n.subscriptionId !== "string" || typeof n.clientState !== "string") continue;
    const owner = await channelOwner("microsoft", n.subscriptionId, n.clientState);
    if (owner) owners.add(owner);
  }
  if (owners.size)
    after(async () => {
      for (const o of owners) await syncMember(o, "microsoft").catch((e) => console.error("[calendar] microsoft ping sync failed", e));
    });
  return new Response(null, { status: 202 });
});

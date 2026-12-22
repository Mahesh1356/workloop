import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { vapidConfig } from "@/lib/server/push";

/** Is push set up on this server, its public key, and my registered browsers. */
export const GET = route({}, async ({ db, user }) => {
  const vapid = vapidConfig();
  const rows = must(
    await db.from("push_subscriptions").select("id,endpoint,user_agent,created_at,last_used_at").eq("user_id", user.id).order("created_at", { ascending: false }),
  );
  return { configured: !!vapid, publicKey: vapid?.publicKey ?? null, subscriptions: rows };
});

const endpoint = z.url().max(2048).refine((u) => u.startsWith("https://"), "Push endpoint must be https");
const subscribeBody = z.object({
  endpoint,
  keys: z.object({ p256dh: z.string().min(16).max(256), auth: z.string().min(8).max(128) }),
});

/** Register this browser for push notifications. */
export const POST = route({ body: subscribeBody }, async ({ db, body, req }) => {
  if (!vapidConfig()) {
    return Response.json({ error: { code: "push_not_configured", message: "Browser notifications are not set up on this server" } }, { status: 503 });
  }
  const id = must(
    await db.rpc("register_push_subscription", {
      p_endpoint: body.endpoint,
      p_p256dh: body.keys.p256dh,
      p_auth: body.keys.auth,
      p_user_agent: (req.headers.get("user-agent") ?? "").slice(0, 512),
    }),
  );
  return Response.json({ subscription: { id } }, { status: 201 });
});

const unsubscribeBody = z.object({ endpoint: z.string().max(2048).optional(), id: z.uuid().optional() }).refine((b) => b.endpoint || b.id, "Pass endpoint or id");

/** Unregister a browser of mine (this one by endpoint, or any of mine by id). */
export const DELETE = route({ body: unsubscribeBody }, async ({ db, body, user }) => {
  let q = db.from("push_subscriptions").delete().eq("user_id", user.id);
  q = body.id ? q.eq("id", body.id) : q.eq("endpoint", body.endpoint!);
  const rows = must(await q.select("id"));
  return { removed: rows.length };
});

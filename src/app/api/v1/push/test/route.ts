import { route } from "@/lib/api/route";
import { sendTestPush, vapidConfig } from "@/lib/server/push";

/** Send a test push to every browser I registered. */
export const POST = route({}, async ({ db, user }) => {
  if (!vapidConfig()) {
    return Response.json({ error: { code: "push_not_configured", message: "Browser notifications are not set up on this server" } }, { status: 503 });
  }
  return sendTestPush(db, user.id);
});

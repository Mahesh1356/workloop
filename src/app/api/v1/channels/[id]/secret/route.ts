import { z } from "zod";
import { route } from "@/lib/api/route";
import { badRequest } from "@/lib/api/errors";
import { loadChannel, newSigningSecret, saveSecrets } from "../../_lib/channels";

const params = z.object({ id: z.uuid() });

/** Make a new signing secret for a generic webhook. The old one stops working at once; the new one is shown only now. */
export const POST = route({ params }, async ({ db, params: p }) => {
  const channel = await loadChannel(db, p.id);
  if (channel.kind !== "webhook") throw badRequest("Only generic webhooks have a signing secret");
  const signing_secret = newSigningSecret();
  await saveSecrets(channel.id, null, signing_secret);
  return { signing_secret };
});

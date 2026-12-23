import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { SendError, sendTest } from "@/lib/server/notify/send";
import type { ChannelKind } from "@/lib/server/notify/format";
import { loadChannel, readSecrets } from "../../_lib/channels";

const params = z.object({ id: z.uuid() });

/** Send a test message now, without the queue, and report what the app answered. */
export const POST = route({ params }, async ({ db, params: p }) => {
  const channel = await loadChannel(db, p.id);
  const s = await readSecrets(channel.id);
  try {
    const status = await sendTest({ kind: channel.kind as ChannelKind, url: s.url, signingSecret: s.signingSecret });
    return { ok: true, status };
  } catch (e) {
    if (e instanceof SendError) throw new ApiError("bad_request", e.message, { status: e.status });
    throw e;
  }
});

import { z } from "zod";
import { route } from "@/lib/api/route";
import { fromDbError, notFound } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import { urlHint, type ChannelKind } from "@/lib/server/notify/format";
import { CHANNEL_SELECT, assertEvents, eventKey, loadChannel, saveSecrets, validateUrl } from "../_lib/channels";
import { PROJECT_EVENTS, SPACE_EVENTS } from "@/lib/server/notify/format";

const params = z.object({ id: z.uuid() });
const body = z.object({
  version: z.number().int().min(1),
  name: z.string().trim().min(1).max(80).optional(),
  events: z.array(eventKey).max(20).optional(),
  enabled: z.boolean().optional(),
  /** A new webhook address, replacing the saved one. */
  url: z.string().trim().min(8).max(2000).optional(),
});

/** Change a channel's name, events, on/off switch or address. */
export const PATCH = route({ params, body }, async ({ db, params: p, body: b }) => {
  const current = await loadChannel(db, p.id);
  const patch: Record<string, unknown> = {};
  if (b.name !== undefined) patch.name = b.name;
  if (b.enabled !== undefined) patch.enabled = b.enabled;
  if (b.events !== undefined) {
    const events = [...new Set(b.events)];
    assertEvents({ project_id: current.project_id, space_id: current.space_id, events: current.project_id ? PROJECT_EVENTS : SPACE_EVENTS }, events);
    patch.events = events;
  }
  let url: URL | null = null;
  if (b.url !== undefined) {
    url = validateUrl(current.kind as ChannelKind, b.url);
    patch.url_hint = urlHint(url);
  }
  const channel = await updateVersioned(db, "notification_channels", p.id, b.version, patch, CHANNEL_SELECT);
  if (url) await saveSecrets(p.id, url.toString());
  return { channel };
});

/** Remove a channel, its saved address and its delivery log. */
export const DELETE = route({ params }, async ({ db, params: p }) => {
  const { data, error } = await db.from("notification_channels").delete().eq("id", p.id).select("id");
  if (error) throw fromDbError(error);
  if (!data?.length) throw notFound("Channel not found");
  return { ok: true };
});

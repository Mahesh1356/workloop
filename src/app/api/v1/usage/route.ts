import { z } from "zod";
import { route } from "@/lib/api/route";
import { CLIENT_USAGE_EVENTS } from "@/lib/shared/usage-events";

const body = z.object({
  events: z
    .array(
      z.object({
        event: z.enum(CLIENT_USAGE_EVENTS),
        detail: z.string().max(40).optional(),
        count: z.number().int().min(1).max(500).optional(),
      }),
    )
    .min(1)
    .max(100),
});

/**
 * Usage events from the web and phone apps (WL-55): screens opened, time in the app, page
 * speed. Only counts are kept (and none while an admin has statistics off); entries the
 * catalog doesn't allow are dropped.
 */
export const POST = route({ body }, async ({ body, track }) => {
  for (const e of body.events) track(e.event, e.detail, e.count);
  return { ok: true };
});

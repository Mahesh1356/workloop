import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";
import { NOTIFICATION_KINDS, normalizePrefs } from "@/lib/shared/notification-prefs";

/** My notification preferences (sounds, which kinds I get in the app and by email). */
export const GET = route({}, async ({ db, user }) => {
  const { data, error } = await db.from("profiles").select("notification_prefs").eq("user_id", user.id).maybeSingle();
  if (error) throw fromDbError(error);
  return { prefs: normalizePrefs(data?.notification_prefs) };
});

const kinds = z.object(Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k, z.boolean().optional()]))).strict();
const body = z
  .object({
    sounds: z.boolean().optional(),
    kinds: kinds.optional(),
    email: z.boolean().optional(),
    email_kinds: kinds.optional(),
    weekly: z.boolean().optional(),
    due_reminder: z.object({ on: z.boolean().optional(), days: z.number().int().min(0).max(14).optional() }).strict().optional(),
  })
  .strict()
  .refine((b) => Object.values(b).some((v) => v !== undefined), "Nothing to change");

/** Change some of my preferences; other keys stay as they are. */
export const PATCH = route({ body }, async ({ db, body }) => {
  const data = must(await db.rpc("set_notification_prefs", { p: body }));
  return { prefs: normalizePrefs(data) };
});

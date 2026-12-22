import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { displayName, version } from "@/lib/shared/schemas";
import { PROFILE_SELECT, saveProfile } from "../admin/_lib/save";

/** My profile. */
export const GET = route({ allowAal1: true }, async ({ db, user }) => {
  const profile = must(await db.from("profiles").select(PROFILE_SELECT).eq("user_id", user.id).single());
  return { profile };
});

const timeZone = z.string().max(64).refine((tz) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, "Unknown time zone");

const body = z.object({
  version,
  display_name: displayName.optional(),
  time_zone: timeZone.optional(),
  date_format: z.enum(["MMM d, yyyy", "d MMM yyyy", "dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd"]).nullable().optional(),
});

/** Update my own name, time zone and date format (always the caller's own row). */
export const PATCH = route({ body }, async ({ db, body, user }) => {
  const { version: v, ...patch } = body;
  const profile = await saveProfile(db, user.id, v, patch);
  return { profile };
});

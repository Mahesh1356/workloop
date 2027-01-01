import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { version } from "@/lib/shared/schemas";

const COLS = "automations_enabled,automations_ai_can_enable,automation_log_days,version";

/** Workspace automation settings (admins): the on/off switch, "Let AI turn flows on" and how long run logs are kept. */
export const GET = route({ auth: "admin", perm: "settings.manage" }, async ({ db }) => {
  return { settings: must(await db.from("workspace_settings").select(COLS).eq("id", 1).single()) };
});

const patchBody = z
  .object({ version, automations_enabled: z.boolean().optional(), automations_ai_can_enable: z.boolean().optional(), automation_log_days: z.number().int().min(1).max(3650).optional() })
  .refine((b) => b.automations_enabled !== undefined || b.automations_ai_can_enable !== undefined || b.automation_log_days !== undefined, "Nothing to change");

export const PATCH = route({ auth: "admin", perm: "settings.manage", body: patchBody }, async ({ db, body, source }) => {
  if (source === "ai" && body.automations_ai_can_enable) throw new ApiError("forbidden", "Only a person can let AI turn flows on, in Settings › Automations.");
  const { version: v, ...patch } = body;
  const { data, error } = await db.from("workspace_settings").update(patch).eq("id", 1).eq("version", v).select(COLS).maybeSingle();
  if (error) throw error;
  if (!data) throw new ApiError("version_conflict", "Someone else saved a newer version", { current: must(await db.from("workspace_settings").select(COLS).eq("id", 1).single()) });
  return { settings: data };
});

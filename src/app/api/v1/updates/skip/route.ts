import { z } from "zod";
import { route } from "@/lib/api/route";
import { got } from "../../admin/_lib/save";
import { ApiError } from "@/lib/api/errors";

/** Hide the banner until the next release (admins). Security releases can't be skipped. */
export const POST = route({ usage: "update_skipped", auth: "admin", perm: "settings.manage", body: z.object({ version: z.string().regex(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/) }) }, async ({ db, body }) => {
  const ws = got(await db.from("workspace_settings").select("latest_version,latest_security").eq("id", 1).single());
  if (ws.latest_security && ws.latest_version === body.version) throw new ApiError("forbidden", "Security releases can't be skipped");
  const { error } = await db.from("workspace_settings").update({ skipped_version: body.version }).eq("id", 1);
  if (error) throw error;
  return { ok: true };
});

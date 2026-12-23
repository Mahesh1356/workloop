import { after } from "next/server";
import { maybePurgeTrash } from "@/lib/server/trash";
import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { ApiError, notFound } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import { version } from "@/lib/shared/schemas";
import { requireSpaceRole, spaceFields, spaceParams } from "../_lib/spaces";

/** Space, my role, members, page tree and trash in one call. */
export const GET = route({ params: spaceParams }, async ({ db, params, user }) => {
  // No-cron fallback: an admin opening a space (and its Trash) also clears old trash.
  if (user.role === "owner" || user.role === "admin") after(maybePurgeTrash);
  const detail = must(await db.rpc("space_detail", { p_space: params.id }));
  if (!detail) throw notFound("Space not found");
  return detail;
});

const patchBody = z
  .object({
    version,
    name: spaceFields.name.optional(),
    description: spaceFields.description.optional(),
    icon: spaceFields.icon.optional(),
    visibility: spaceFields.visibility.optional(),
  })
  .refine((b) => Object.keys(b).length > 1, "Nothing to change");

/** Rename, describe, change icon or visibility (space admins). */
export const PATCH = route({ params: spaceParams, body: patchBody }, async ({ db, params, body }) => {
  await requireSpaceRole(db, params.id, "admin");
  const { version: v, ...patch } = body;
  const space = await updateVersioned(db, "spaces", params.id, v, patch);
  return { space };
});

/** Move a space to the trash (space admins). Restore within 30 days. */
export const DELETE = route({ params: spaceParams }, async ({ db, params }) => {
  await requireSpaceRole(db, params.id, "admin");
  const rows = must(await db.from("spaces").update({ deleted_at: new Date().toISOString() }).eq("id", params.id).is("deleted_at", null).select("id"));
  if (!rows.length) throw new ApiError("conflict", "This space is already in the trash");
  return { ok: true };
});

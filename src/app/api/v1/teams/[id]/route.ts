import { z } from "zod";
import { route } from "@/lib/api/route";
import { conflict } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import { version } from "@/lib/shared/schemas";

const params = z.object({ id: z.uuid() });
const patchBody = z.object({
  version,
  name: z.string().trim().min(1, "Enter a name").max(80).optional(),
  description: z.string().trim().max(500).nullish(),
});

/** Rename or describe a team (admins). */
export const PATCH = route({ auth: "admin", params, body: patchBody }, async ({ db, params, body }) => {
  const patch: { name?: string; description?: string | null } = {};
  if (body.name !== undefined) patch.name = body.name;
  if (body.description !== undefined) patch.description = body.description || null;
  try {
    const team = await updateVersioned(db, "teams", params.id, body.version, patch, "id,name,description,version,created_at");
    return { team };
  } catch (e) {
    if ((e as { code?: string }).code === "conflict") throw conflict("A team with that name already exists");
    throw e;
  }
});

/** Delete a team (admins). Its project access goes with it; people stay. */
export const DELETE = route({ auth: "admin", params }, async ({ db, params }) => {
  const { data, error } = await db.from("teams").update({ deleted_at: new Date().toISOString() }).eq("id", params.id).is("deleted_at", null).select("id").maybeSingle();
  if (error) throw error;
  if (!data) return { ok: true, alreadyDeleted: true };
  return { ok: true };
});

import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { ApiError, conflict, fromDbError, notFound } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import { version } from "@/lib/shared/schemas";
import { ROLE_SELECT } from "@/lib/shared/permissions";

const params = z.object({ id: z.uuid() });
const patchBody = z
  .object({
    version,
    name: z.string().trim().min(1, "Enter a name").max(60).optional(),
    description: z.string().trim().max(300).optional(),
    base: z.string().min(1).max(20).optional(),
    permissions: z.array(z.string().max(40)).max(40).optional(),
  })
  .strict();

/** Edit a role. Default roles keep their access level; the Owner role can't change. */
export const PATCH = route({ auth: "member", params, body: patchBody }, async ({ db, params, body }) => {
  const { version: v, ...rest } = body;
  try {
    const role = await updateVersioned(db, "roles", params.id, v, rest, ROLE_SELECT);
    return { role };
  } catch (e) {
    if (e instanceof ApiError && e.code === "conflict") throw conflict("A role with this name already exists");
    throw e;
  }
});

const delQuery = z.object({ replace_with: z.uuid().optional() });

/** Delete a custom role. Anyone holding it moves to `replace_with` (same kind of role) first. */
export const DELETE = route({ auth: "member", params, query: delQuery }, async ({ db, params, query }) => {
  const exists = must(await db.from("roles").select("id").eq("id", params.id).maybeSingle());
  if (!exists) throw notFound("Role not found");
  const { error } = await db.rpc("delete_role", { p_role: params.id, p_replace: query.replace_with });
  if (error) {
    if (error.code === "P0002") throw notFound("Role not found");
    if (error.code === "22023") throw new ApiError("bad_request", error.message);
    throw fromDbError(error);
  }
  return { ok: true };
});

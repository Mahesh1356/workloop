import { z } from "zod";
import { route } from "@/lib/api/route";
import { badRequest, forbidden } from "@/lib/api/errors";
import { version } from "@/lib/shared/schemas";
import { saveProfile } from "../../_lib/save";

const body = z
  .object({
    version,
    role: z.enum(["owner", "admin", "member", "guest"]).optional(),
    /** A workspace role (default or custom). Use role "owner" with Transfer ownership instead. */
    role_id: z.uuid().optional(),
    deactivated: z.boolean().optional(),
  })
  .refine((b) => b.role !== undefined || b.role_id !== undefined || b.deactivated !== undefined, { message: "Nothing to change" });

/**
 * Change someone's workspace role or (de)activate them (admins). The database
 * guard enforces the owner rules: only an owner can make or unmake owners,
 * and the last owner can't step down.
 */
export const PATCH = route({ auth: "admin", perm: "people.manage", params: z.object({ id: z.uuid() }), body }, async ({ db, params, body, user }) => {
  if (body.deactivated !== undefined && params.id === user.id) throw badRequest("You can't deactivate yourself");
  if (body.role === "owner" && user.role !== "owner") throw forbidden("Only the workspace owner can make someone an owner");
  const patch: { workspace_role?: typeof body.role; role_id?: string; deactivated_at?: string | null } = {};
  if (body.role_id) patch.role_id = body.role_id;
  else if (body.role) patch.workspace_role = body.role;
  if (body.deactivated !== undefined) patch.deactivated_at = body.deactivated ? new Date().toISOString() : null;
  const person = await saveProfile(db, params.id, body.version, patch);
  return { person };
});

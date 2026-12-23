import { z } from "zod";
import { route } from "@/lib/api/route";
import { got } from "../../admin/_lib/save";
import { ApiError } from "@/lib/api/errors";

/** Revoke a pending invite (admins). Accepted invites can't be revoked. */
export const DELETE = route({ auth: "admin", perm: "people.manage", params: z.object({ id: z.uuid() }) }, async ({ db, params }) => {
  const row = got(await db.from("invites").select("id,accepted_at,revoked_at").eq("id", params.id).maybeSingle(), "Invite not found");
  if (row.accepted_at) throw new ApiError("conflict", "This invite was already accepted");
  if (!row.revoked_at) {
    const { error } = await db.from("invites").update({ revoked_at: new Date().toISOString() }).eq("id", params.id).is("accepted_at", null);
    if (error) throw error;
  }
  return { ok: true };
});

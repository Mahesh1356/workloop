import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { got } from "../../../_lib/save";
import { badRequest } from "@/lib/api/errors";

/**
 * Hand the workspace to someone else (owner only): they become the owner and
 * you become an admin. Both changes run as you, so the database guard checks them.
 */
export const POST = route({ auth: "owner", params: z.object({ id: z.uuid() }) }, async ({ db, params, user }) => {
  if (params.id === user.id) throw badRequest("You already own this workspace");
  const target = got(await db.from("profiles").select("user_id,workspace_role,deactivated_at").eq("user_id", params.id).maybeSingle(), "Person not found");
  if (target.deactivated_at) throw badRequest("Reactivate this person before making them the owner");
  if (target.workspace_role === "guest") throw badRequest("Guests can't own the workspace. Make them a member first.");
  must(await db.from("profiles").update({ workspace_role: "owner" }).eq("user_id", params.id).select("user_id").single());
  must(await db.from("profiles").update({ workspace_role: "admin" }).eq("user_id", user.id).select("user_id").single());
  return { ok: true };
});

import "server-only";
import { z } from "zod";
import type { Db } from "@/lib/server/supabase";
import { forbidden, fromDbError, notFound } from "@/lib/api/errors";

export const spaceParams = z.object({ id: z.uuid() });
export const spaceRole = z.enum(["admin", "member", "viewer"]);
export const spaceFields = {
  name: z.string().trim().min(1, "Enter a name").max(120),
  description: z.string().trim().max(2000).nullable(),
  icon: z.string().trim().max(60).regex(/^[a-z0-9-]+$/, "Pick an icon from the list").nullable(),
  visibility: z.enum(["workspace", "private"]),
};

/** My role in a space (null = can't see it). Throws 404 / 403. */
export async function requireSpaceRole(db: Db, id: string, need?: "edit" | "admin") {
  const r = await db.rpc("my_space_role", { p_space: id });
  if (r.error) throw fromDbError(r.error);
  const role = r.data as "admin" | "member" | "viewer" | null;
  if (!role) throw notFound("Space not found");
  if (need === "admin" && role !== "admin") throw forbidden("Only space admins can do this");
  if (need === "edit" && role === "viewer") throw forbidden("You can only read this space");
  return role;
}

export const MEMBER_SELECT =
  "id,role,version,user_id,team_id,user:profiles(user_id,display_name,email,avatar_path,workspace_role),team:teams(id,name)";

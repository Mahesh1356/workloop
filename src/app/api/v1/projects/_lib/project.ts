import "server-only";
import { z } from "zod";
import type { Db } from "@/lib/server/supabase";
import { forbidden, notFound, fromDbError } from "@/lib/api/errors";
import { projectKey } from "@/lib/shared/schemas";

export type ProjectRole = "admin" | "member" | "viewer";
export type ProjectRef = {
  id: string;
  key: string;
  my_role: ProjectRole | null;
  archived_at: string | null;
  deleted_at: string | null;
  version: number;
  via_alias: boolean;
};

/** Route params for /projects/[key]/... (key or an old alias, any case). */
export const keyParams = z.object({ key: z.string().trim().min(2).max(6).regex(/^[A-Za-z][A-Za-z0-9]{1,5}$/) });
export const keyIdParams = keyParams.extend({ id: z.uuid() });

export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex color like #3b82f6");
export const iconName = z.string().regex(/^[a-z0-9-]{1,40}$/, "Unknown icon");
export { projectKey };

const RANK: Record<ProjectRole, number> = { viewer: 1, member: 2, admin: 3 };

/** Resolve key or alias to a project the caller can see (one query, RLS applies). */
export async function resolveProject(db: Db, key: string, need?: ProjectRole): Promise<ProjectRef> {
  const { data, error } = await db.rpc("project_ref", { p_key: key }).maybeSingle();
  if (error) throw fromDbError(error);
  const ref = data as ProjectRef | null;
  if (!ref || !ref.my_role) throw notFound("Project not found");
  if (need && RANK[ref.my_role] < RANK[need]) {
    throw forbidden(need === "admin" ? "Only project admins can do this" : "You can only view this project");
  }
  return ref;
}

export const pointScale = z
  .array(z.number().int().min(0).max(1000))
  .min(1, "Add at least one value")
  .max(20)
  .refine((a) => new Set(a).size === a.length, "Values must be different");

export const MEMBER_SELECT =
  "id,role_id,role,version,created_at,user_id,team_id,user:profiles(user_id,display_name,email,avatar_path,workspace_role),team:teams(id,name)";

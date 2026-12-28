import "server-only";
import { z } from "zod";
import { ApiError, badRequest } from "@/lib/api/errors";
import type { Db } from "@/lib/server/supabase";
import { hashToken } from "@/lib/server/tokens";

export const inviteAccess = z.object({
  role: z.enum(["member", "admin", "guest"]).default("member"),
  role_id: z.uuid().optional(),
  project_ids: z.array(z.uuid()).max(50).default([]),
  project_role: z.enum(["viewer", "member"]).default("viewer"),
  project_role_id: z.uuid().optional(),
  project_access: z.enum(["all", "selected"]).default("all"),
});

export async function resolveInviteAccess(db: Db, body: z.output<typeof inviteAccess>) {
  let role = body.role;
  if (body.role_id) {
    const { data } = await db.from("roles").select("scope,base").eq("id", body.role_id).maybeSingle();
    if (!data || data.scope !== "workspace" || data.base === "owner") throw badRequest("Pick a workspace role");
    role = data.base as typeof role;
  }

  const project_access = role === "member" ? body.project_access : "all";
  const project_ids = [...new Set(body.project_ids)];
  const carriesProjects = role === "guest" || project_access === "selected";
  if (!carriesProjects && project_ids.length) throw badRequest("Only guests and members with selected projects get chosen projects");
  if (project_access === "selected" && !project_ids.length) throw badRequest("Pick at least one project");
  if (carriesProjects && project_ids.length) {
    const { count } = await db.from("projects").select("id", { head: true, count: "exact" }).in("id", project_ids).is("deleted_at", null);
    if ((count ?? 0) !== project_ids.length) throw badRequest("One of the chosen projects doesn't exist");
  }
  return {
    role,
    role_id: body.role_id ?? null,
    project_ids,
    project_role: body.project_role,
    project_role_id: body.project_role_id ?? null,
    project_access,
  };
}

export type InviteRow = {
  id: string;
  email: string | null;
  role: "owner" | "admin" | "member" | "guest";
  role_id: string | null;
  project_role_id: string | null;
  project_access: "all" | "selected";
  project_ids: string[];
  project_role: "admin" | "member" | "viewer";
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
};

/** Look up an invite by its token with the service client and check it can still be used. */
export async function usableInvite(svc: Db, token: string): Promise<InviteRow> {
  const { data } = await svc
    .from("invites")
    .select("id,email,role,role_id,project_ids,project_role,project_role_id,project_access,expires_at,accepted_at,revoked_at")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  if (!data) throw new ApiError("not_found", "This invite link isn't valid. Ask a workspace admin for a new one.");
  if (data.accepted_at) throw new ApiError("forbidden", "This invite link was already used. Sign in instead, or ask for a new link.");
  if (data.revoked_at) throw new ApiError("forbidden", "This invite was cancelled. Ask a workspace admin for a new link.");
  if (new Date(data.expires_at).getTime() < Date.now()) throw new ApiError("forbidden", "This invite has expired. Ask a workspace admin for a new link.");
  return data as InviteRow;
}

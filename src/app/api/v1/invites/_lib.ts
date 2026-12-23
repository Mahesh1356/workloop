import "server-only";
import { ApiError } from "@/lib/api/errors";
import type { Db } from "@/lib/server/supabase";
import { hashToken } from "@/lib/server/tokens";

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

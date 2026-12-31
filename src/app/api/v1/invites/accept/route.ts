import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, badRequest, conflict } from "@/lib/api/errors";
import { displayName, email, password } from "@/lib/shared/schemas";
import { issueRecoveryCodes } from "@/lib/server/recovery-codes";
import { usableInvite } from "../_lib";

const body = z.object({ token: z.string().min(20).max(200), displayName, email, password });

/**
 * Accept an invite: create the account with the invite's role (service client,
 * allowed for invites only), give guests their projects, mark the invite used,
 * then sign the new person in.
 */
export const POST = route({ usage: "invite_accepted", auth: "public", body, limit: "invite" }, async ({ body, service, db }) => {
  const svc = service();
  const invite = await usableInvite(svc, body.token);
  if (invite.email && invite.email.toLowerCase() !== body.email) {
    throw badRequest("This invite is for a different email address");
  }
  const { data: existing } = await svc.from("profiles").select("user_id").ilike("email", body.email.replace(/[\\%_]/g, "\\$&")).maybeSingle();
  if (existing) throw conflict("An account with this email already exists. Please sign in instead.");

  // Claim the invite first so two tabs can't both use it.
  const now = new Date().toISOString();
  const { data: claimed } = await svc
    .from("invites")
    .update({ accepted_at: now })
    .eq("id", invite.id)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .gt("expires_at", now)
    .select("id")
    .maybeSingle();
  if (!claimed) throw new ApiError("forbidden", "This invite link was already used. Sign in instead, or ask for a new link.");
  const release = () => svc.from("invites").update({ accepted_at: null }).eq("id", invite.id);

  const created = await svc.auth.admin.createUser({
    email: body.email,
    password: body.password,
    email_confirm: true,
    user_metadata: { display_name: body.displayName },
  });
  if (created.error || !created.data.user) {
    await release();
    if (/already|exists|registered/i.test(created.error?.message ?? "")) throw conflict("An account with this email already exists. Please sign in instead.");
    throw badRequest(created.error?.message ?? "Could not create the account");
  }
  const userId = created.data.user.id;
  const { error: pErr } = await svc.from("profiles").insert({ user_id: userId, email: body.email, display_name: body.displayName, workspace_role: invite.role, project_access: invite.role === "member" ? invite.project_access : "all", ...(invite.role_id ? { role_id: invite.role_id } : {}) });
  if (pErr) {
    await svc.auth.admin.deleteUser(userId);
    await release();
    throw new ApiError("internal", "Could not create the profile");
  }
  if ((invite.role === "guest" || (invite.role === "member" && invite.project_access === "selected")) && invite.project_ids.length) {
    const { data: projects } = await svc.from("projects").select("id").in("id", invite.project_ids).is("deleted_at", null);
    const rows = (projects ?? []).map((p) => ({ project_id: p.id, user_id: userId, role: invite.project_role === "member" ? ("member" as const) : ("viewer" as const),
      ...(invite.project_role_id ? { role_id: invite.project_role_id } : {}) }));
    if (rows.length) await svc.from("project_members").insert(rows);
  }
  await svc.from("invites").update({ accepted_by: userId }).eq("id", invite.id);

  // Recovery codes (WL-74), shown once on the next screen; saving them is required.
  const recoveryCodes = await issueRecoveryCodes(svc, userId);
  const signIn = await db.auth.signInWithPassword({ email: body.email, password: body.password });
  if (signIn.error) return { ok: true, signedIn: false, recoveryCodes };
  return { ok: true, signedIn: true, recoveryCodes };
});

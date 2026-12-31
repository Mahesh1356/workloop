import { clearSiteUrlCache, requestOrigin, toSiteOrigin } from "@/lib/server/app-url";
import { route } from "@/lib/api/route";
import { ApiError, forbidden } from "@/lib/api/errors";
import { setupOwnerSchema } from "@/lib/shared/schemas";
import { env } from "@/lib/server/env";
import { safeEqual } from "@/lib/server/tokens";
import { issueRecoveryCodes } from "@/lib/server/recovery-codes";

/**
 * Create the Owner account on first run. Whoever deployed Workloop holds
 * WORKLOOP_SECRET, so asking for it stops a stranger from claiming a fresh deploy.
 */
export const POST = route({ auth: "public", body: setupOwnerSchema, limit: "setup" }, async ({ body, service, db, req }) => {
  const svc = service();
  const { count } = await svc.from("profiles").select("user_id", { head: true, count: "exact" }).eq("workspace_role", "owner");
  if ((count ?? 0) > 0) throw forbidden("This workspace already has an owner. Please sign in.");
  if (!safeEqual(body.secret.trim(), env.workloopSecret!)) throw forbidden("That secret doesn't match WORKLOOP_SECRET");

  const created = await svc.auth.admin.createUser({
    email: body.email,
    password: body.password,
    email_confirm: true,
    user_metadata: { display_name: body.displayName },
  });
  if (created.error || !created.data.user) throw new ApiError("bad_request", created.error?.message ?? "Could not create the account");
  const { error } = await svc.from("profiles").insert({
    user_id: created.data.user.id,
    email: body.email,
    display_name: body.displayName,
    workspace_role: "owner",
  });
  if (error) {
    await svc.auth.admin.deleteUser(created.data.user.id);
    throw new ApiError("internal", "Could not create the owner profile");
  }
  // Remember the address the owner set Workloop up on, for links in invites and notifications.
  // APP_URL or Vercel's production domain still come first; an admin confirms later changes.
  const site = toSiteOrigin(req.headers.get("origin")) ?? toSiteOrigin(requestOrigin(req));
  await svc
    .from("workspace_settings")
    .update({ installed_version: process.env.NEXT_PUBLIC_WORKLOOP_VERSION ?? "0.1.0", ...(site ? { site_url: site } : {}) })
    .eq("id", 1);
  clearSiteUrlCache();
  const signIn = await db.auth.signInWithPassword({ email: body.email, password: body.password });
  // Recovery codes (WL-74), shown once on the next screen: the owner has nobody else to reset their password.
  const recoveryCodes = await issueRecoveryCodes(svc, created.data.user.id);
  if (signIn.error) throw new ApiError("internal", "Account created, but sign-in failed. Please sign in.");
  return { ok: true, recoveryCodes };
});

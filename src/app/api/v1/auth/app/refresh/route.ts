import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { createAnonClient } from "@/lib/server/supabase";
import { jwtClaims, tokensOf } from "@/lib/server/app-auth";

const body = z.object({
  refreshToken: z.string().min(8).max(512),
  /** The app's version now, if it changed since sign-in (shown in Profile). */
  appVersion: z.string().trim().regex(/^\d+\.\d+\.\d+([-+][0-9A-Za-z.-]+)?$/).max(32).optional(),
});

const ended = () => new ApiError("unauthorized", "This phone was signed out. Sign in again.");

/**
 * Swap the refresh token for a new pair. Each refresh token works once: the
 * answer carries the next one. Reusing an old one (outside a 10-second grace
 * period) ends the phone's sign-in, so a stolen token can't be used quietly.
 * Removed phones and turned-off accounts get 401.
 */
export const POST = route({ auth: "public", body }, async ({ body, service }) => {
  const anon = createAnonClient();
  const { data, error } = await anon.auth.refreshSession({ refresh_token: body.refreshToken });
  if (error || !data.session) throw ended();
  const s = data.session;
  const sessionId = jwtClaims(s.access_token)?.session_id;
  const svc = service();
  const { data: phone } = sessionId
    ? await svc.from("app_sessions").select("id,user_id,revoked_at,app_version").eq("auth_session_id", sessionId).maybeSingle()
    : { data: null };
  const { data: profile } = phone ? await svc.from("profiles").select("deactivated_at").eq("user_id", phone.user_id).maybeSingle() : { data: null };
  if (!phone || phone.revoked_at || !profile || profile.deactivated_at) {
    // Not a phone sign-in, or one that was removed: end the auth session too.
    await svc.auth.admin.signOut(s.access_token, "local").catch(() => {});
    throw ended();
  }
  const patch: { last_used_at: string; app_version?: string } = { last_used_at: new Date().toISOString() };
  if (body.appVersion && body.appVersion !== phone.app_version) patch.app_version = body.appVersion;
  await svc.from("app_sessions").update(patch).eq("id", phone.id);
  return { ...tokensOf(s), device: { id: phone.id } };
});

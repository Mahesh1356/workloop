import { NextResponse } from "next/server";
import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { signInSchema } from "@/lib/shared/schemas";
import { createAnonClient } from "@/lib/server/supabase";
import { jwtClaims, tokensOf } from "@/lib/server/app-auth";
import { deviceSchema } from "../_lib/app";

const body = signInSchema.extend({ device: deviceSchema });

/**
 * Phone app sign-in with email and password. Answers the app's own access and
 * refresh tokens and registers the phone (Profile › Signed-in phones). When
 * two-step sign-in is on, mfaRequired is true and the tokens only work for
 * /auth/app/mfa/verify and the two-step routes until the code is checked.
 * Same limits as the web sign-in: 5 tries per 15 minutes per IP and per email.
 */
export const POST = route({ usage: "sign_in", auth: "public", body, limit: "signin" }, async ({ body, db, service }) => {
  await checkRateLimit(db, "signin", `email:${body.email}`);
  const anon = createAnonClient();
  const { data, error } = await anon.auth.signInWithPassword({ email: body.email, password: body.password });
  if (error || !data.session) throw new ApiError("unauthorized", "Wrong email or password");
  const svc = service();
  const { data: profile } = await svc.from("profiles").select("deactivated_at").eq("user_id", data.user.id).maybeSingle();
  const sessionId = jwtClaims(data.session.access_token)?.session_id;
  if (!profile || profile.deactivated_at || !sessionId) {
    await svc.auth.admin.signOut(data.session.access_token, "local").catch(() => {});
    throw new ApiError("forbidden", "This account doesn't have access to the workspace");
  }
  const { data: factors } = await svc.auth.admin.mfa.listFactors({ userId: data.user.id });
  const totp = (factors?.factors ?? []).find((f) => f.factor_type === "totp" && f.status === "verified");
  const reg = await svc.rpc("app_session_start", {
    p_user: data.user.id,
    p_auth_session: sessionId,
    p_device_name: body.device.name,
    p_platform: body.device.platform,
    p_app_version: (body.device.appVersion ?? null) as string,
  });
  if (reg.error) {
    await svc.auth.admin.signOut(data.session.access_token, "local").catch(() => {});
    throw new ApiError("internal", "Couldn't finish signing in");
  }
  const phone = reg.data as unknown as { id: string };
  return NextResponse.json({
    ...tokensOf(data.session),
    mfaRequired: !!totp,
    /** The verified authenticator to send the code for, when mfaRequired. */
    factorId: totp?.id ?? null,
    user: { id: data.user.id, email: data.user.email },
    device: { id: phone.id },
  });
});

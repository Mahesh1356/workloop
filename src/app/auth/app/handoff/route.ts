import { connection, NextResponse, type NextRequest } from "next/server";
import { createServiceClient, createUserClient, type CookieToSet } from "@/lib/server/supabase";
import { hashToken } from "@/lib/server/tokens";
import { jwtClaims } from "@/lib/server/app-auth";
import { requestOrigin } from "@/lib/server/app-url";
import { checkRateLimit, clientIp } from "@/lib/api/rate-limit";
import { ApiError } from "@/lib/api/errors";
import { missingEnv } from "@/lib/server/env";

type Handoff = { app_session_id: string; user_id: string; doc_id: string; next_path: string; aal: "aal1" | "aal2" };

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

/**
 * Opens a one-time link from POST /api/v1/auth/app/web-session (the phone
 * app's WebView): signs the browser in as the same person and goes to the
 * editor page. Each code works once, for 60 seconds. Not linked from anywhere
 * on the site.
 */
export async function GET(req: NextRequest) {
  await connection();
  const origin = requestOrigin(req) ?? req.nextUrl.origin;
  const fail = () => NextResponse.redirect(new URL("/app/expired", origin), { status: 303, headers: NO_STORE });
  if (missingEnv().length) return fail();
  const code = req.nextUrl.searchParams.get("code") ?? "";
  if (!/^[A-Za-z0-9_-]{30,64}$/.test(code)) return fail();
  const svc = createServiceClient();
  try {
    await checkRateLimit(svc, "public_doc", `handoff:${clientIp(req)}`);
  } catch (e) {
    if (e instanceof ApiError) return fail();
    throw e;
  }
  const { data } = await svc.rpc("app_handoff_take", { p_hash: hashToken(code) });
  const h = data as Handoff | null;
  if (!h) return fail();

  // A fresh browser session for the same person: a server-made sign-in link,
  // used here at once (nothing is emailed).
  const { data: u } = await svc.auth.admin.getUserById(h.user_id);
  const email = u?.user?.email;
  if (!email) return fail();
  const { data: link, error: linkErr } = await svc.auth.admin.generateLink({ type: "magiclink", email });
  if (linkErr || !link?.properties?.hashed_token) return fail();
  const pending: CookieToSet[] = [];
  const client = createUserClient(req, pending);
  const { data: v, error } = await client.auth.verifyOtp({ type: "magiclink", token_hash: link.properties.hashed_token });
  const sessionId = v?.session ? jwtClaims(v.session.access_token)?.session_id : undefined;
  if (error || !v?.session || !sessionId) return fail();
  await svc.rpc("app_web_session_start", {
    p_auth_session: sessionId,
    p_app_session: h.app_session_id,
    p_user: h.user_id,
    p_aal: h.aal,
    p_doc: h.doc_id,
  });

  const res = NextResponse.redirect(new URL(h.next_path, origin), { status: 303, headers: NO_STORE });
  for (const c of pending) res.cookies.set(c.name, c.value, c.options);
  return res;
}

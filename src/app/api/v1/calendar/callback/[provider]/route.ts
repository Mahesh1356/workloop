import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/lib/api/route";
import { unseal } from "@/lib/server/seal";
import { finishConnect, MeetingError } from "@/lib/server/calendar/providers";
import { appCredentials, saveConnection } from "@/lib/server/calendar/store";
import { publicOrigin } from "@/app/api/v1/integrations/_lib/github";
import { CONNECT_COOKIE, COOKIE_PATH, providerParams, redirectUri, type ConnectState } from "../../_lib";

const query = z.object({ code: z.string().max(4000).optional(), state: z.string().max(200).optional(), error: z.string().max(200).optional() });
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

function savedState(cookie: string | undefined): ConnectState | null {
  try {
    return cookie ? (JSON.parse(unseal(cookie)) as ConnectState) : null;
  } catch {
    return null;
  }
}

/** Google or Microsoft sends people back here after they allow (or refuse) Workloop. */
export const GET = route({ auth: "optional", params: providerParams, query }, async ({ req, user, params: { provider }, query: q, setCookie }) => {
  const origin = await publicOrigin(req);
  const back = (key: string, value: string) => NextResponse.redirect(`${origin}/calendar?${key}=${encodeURIComponent(value)}`, 302);
  const s = savedState(req.cookies.get(CONNECT_COOKIE)?.value);
  setCookie({ name: CONNECT_COOKIE, value: "", options: { httpOnly: true, sameSite: "lax", path: COOKIE_PATH, maxAge: 0 } });
  if (q.error === "access_denied") return back("connect_error", "You didn't allow access, so nothing was connected.");
  if (!user || user.role === "guest" || !s || s.exp < Date.now() || s.user !== user.id || s.provider !== provider || !q.state || !same(q.state, s.state) || !q.code) {
    return back("connect_error", "That sign-in didn't finish or took too long. Try connecting again.");
  }
  try {
    const app = await appCredentials(provider);
    const r = await finishConnect(provider, app, { code: q.code, verifier: s.verifier, redirectUri: await redirectUri(req, provider) });
    await saveConnection(user.id, provider, r.email, r.tokens);
  } catch (e) {
    if (!(e instanceof MeetingError)) console.error("[meetings] connect failed", e);
    return back("connect_error", e instanceof MeetingError ? e.message : "Couldn't connect the account. Try again.");
  }
  return back("connected", provider);
});

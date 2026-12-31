import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { route } from "@/lib/api/route";
import { seal } from "@/lib/server/seal";
import { authorizeUrl, MeetingError } from "@/lib/server/calendar/providers";
import { appCredentials } from "@/lib/server/calendar/store";
import { publicOrigin } from "@/app/api/v1/integrations/_lib/github";
import { CONNECT_COOKIE, COOKIE_PATH, providerParams, redirectUri, type ConnectState } from "../../_lib";

/** Send someone to Google or Microsoft to allow Workloop to make meetings for them. */
export const GET = route({ auth: "member", params: providerParams }, async ({ req, user, params: { provider }, setCookie }) => {
  try {
    const app = await appCredentials(provider);
    const s: ConnectState = { user: user.id, provider, state: randomBytes(24).toString("base64url"), verifier: randomBytes(48).toString("base64url"), exp: Date.now() + 10 * 60_000 };
    setCookie({
      name: CONNECT_COOKIE,
      value: seal(JSON.stringify(s)),
      // Lax, so it comes along when the provider sends the browser back.
      options: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: COOKIE_PATH, maxAge: 600 },
    });
    return NextResponse.redirect(authorizeUrl(provider, app, { redirectUri: await redirectUri(req, provider), state: s.state, verifier: s.verifier }), 302);
  } catch (e) {
    if (!(e instanceof MeetingError)) throw e;
    return NextResponse.redirect(`${await publicOrigin(req)}/calendar?connect_error=${encodeURIComponent(e.message)}`, 302);
  }
});

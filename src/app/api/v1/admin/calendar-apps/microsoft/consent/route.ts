import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { route } from "@/lib/api/route";
import { seal } from "@/lib/server/seal";
import { microsoftConsentUrl } from "@/lib/server/calendar/org-access";
import { MeetingError } from "@/lib/server/calendar/providers";
import { appCredentials } from "@/lib/server/calendar/store";
import { publicOrigin } from "@/app/api/v1/integrations/_lib/github";
import { CONNECT_COOKIE, COOKIE_PATH, redirectUri, type ConnectState } from "../../../../calendar/_lib";

/**
 * Send an admin to Microsoft to approve Workloop for the whole company, so every member's
 * calendar shows without them connecting. Microsoft sends them back to the usual redirect address.
 */
export const GET = route({ perm: "settings.manage" }, async ({ req, user, setCookie }) => {
  const origin = await publicOrigin(req);
  try {
    const app = await appCredentials("microsoft");
    if (!app.tenantId) throw new MeetingError("Add the Directory (tenant) ID first: company-wide access is for one company.");
    const s: ConnectState = {
      user: user.id,
      provider: "microsoft",
      kind: "org",
      state: randomBytes(24).toString("base64url"),
      verifier: "",
      exp: Date.now() + 10 * 60_000,
    };
    setCookie({
      name: CONNECT_COOKIE,
      value: seal(JSON.stringify(s)),
      options: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: COOKIE_PATH, maxAge: 600 },
    });
    return NextResponse.redirect(microsoftConsentUrl(app, { redirectUri: await redirectUri(req, "microsoft"), state: s.state }), 302);
  } catch (e) {
    if (!(e instanceof MeetingError)) throw e;
    return NextResponse.redirect(`${origin}/settings/meetings?connect_error=${encodeURIComponent(e.message)}`, 302);
  }
});

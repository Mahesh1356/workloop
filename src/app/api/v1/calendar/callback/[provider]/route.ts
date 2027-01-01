import { timingSafeEqual } from "node:crypto";
import { NextResponse, after } from "next/server";
import { z } from "zod";
import { route } from "@/lib/api/route";
import { unseal } from "@/lib/server/seal";
import { checkMicrosoftOrg } from "@/lib/server/calendar/org-access";
import { finishConnect, MeetingError } from "@/lib/server/calendar/providers";
import { appCredentials, loadApps, saveApp, saveConnection } from "@/lib/server/calendar/store";
import { syncMember } from "@/lib/server/calendar/sync";
import { publicOrigin } from "@/app/api/v1/integrations/_lib/github";
import { isCalendarProvider } from "@/lib/shared/meetings";
import { CONNECT_COOKIE, COOKIE_PATH, providerParams, redirectUri, type ConnectState } from "../../_lib";

const query = z.object({
  code: z.string().max(4000).optional(),
  state: z.string().max(200).optional(),
  error: z.string().max(200).optional(),
  // Microsoft's admin approval answers with these instead of a code.
  admin_consent: z.string().max(10).optional(),
  tenant: z.string().max(100).optional(),
});
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

function savedState(cookie: string | undefined): ConnectState | null {
  try {
    return cookie ? (JSON.parse(unseal(cookie)) as ConnectState) : null;
  } catch {
    return null;
  }
}

/** Google, Microsoft or Zoom sends people back here after they allow (or refuse) Workloop. */
export const GET = route({ auth: "optional", params: providerParams, query }, async ({ req, user, db, params: { provider }, query: q, setCookie }) => {
  const origin = await publicOrigin(req);
  const s = savedState(req.cookies.get(CONNECT_COOKIE)?.value);
  const page = s?.kind === "org" ? "/settings/meetings" : "/calendar";
  const back = (key: string, value: string) => NextResponse.redirect(`${origin}${page}?${key}=${encodeURIComponent(value)}`, 302);
  setCookie({ name: CONNECT_COOKIE, value: "", options: { httpOnly: true, sameSite: "lax", path: COOKIE_PATH, maxAge: 0 } });
  if (q.error === "access_denied") return back("connect_error", "You didn't allow access, so nothing was connected.");
  if (!user || user.role === "guest" || !s || s.exp < Date.now() || s.user !== user.id || s.provider !== provider || !q.state || !same(q.state, s.state)) {
    return back("connect_error", "That sign-in didn't finish or took too long. Try again.");
  }

  if (s.kind === "org") {
    // An admin approved Workloop for the whole company at Microsoft.
    const { data: perms } = await db.rpc("my_permissions");
    if (provider !== "microsoft" || !(perms ?? []).includes("settings.manage")) return back("connect_error", "Only people who manage settings can allow company-wide access.");
    if (q.error || q.admin_consent?.toLowerCase() !== "true") return back("connect_error", "Microsoft didn't approve company-wide access.");
    try {
      const creds = await appCredentials(provider);
      await checkMicrosoftOrg(creds);
      const cur = (await loadApps()).find((a) => a.provider === provider)!;
      if (!(await saveApp({ ...cur, org_enabled: true }, undefined, user.id))) return back("connect_error", "Someone else saved these settings meanwhile. Try again.");
    } catch (e) {
      if (!(e instanceof MeetingError)) console.error("[calendar] company-wide approval failed", e);
      return back("connect_error", e instanceof MeetingError ? e.message : "Couldn't turn on company-wide access. Try again.");
    }
    return back("org", provider);
  }

  if (!q.code) return back("connect_error", "That sign-in didn't finish or took too long. Try connecting again.");
  try {
    const app = await appCredentials(provider);
    const r = await finishConnect(provider, app, { code: q.code, verifier: s.verifier, redirectUri: await redirectUri(req, provider) });
    await saveConnection(user.id, provider, r.email, r.tokens, r.canRead);
  } catch (e) {
    if (!(e instanceof MeetingError)) console.error("[meetings] connect failed", e);
    return back("connect_error", e instanceof MeetingError ? e.message : "Couldn't connect the account. Try again.");
  }
  // Show their meetings on the Calendar right away.
  if (isCalendarProvider(provider)) after(() => syncMember(user.id, provider, { force: true }).catch((e) => console.error("[calendar] first sync failed", e)));
  return back("connected", provider);
});

import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { approve, checkAuthorizeRequest, isLoopback, redirectLabel, OAuthError, OAUTH_SCOPES, RedirectableError, redirectWith, type AuthorizeParams } from "@/lib/server/oauth";
import type { NextRequest } from "next/server";

/**
 * The consent screen's API (/oauth/authorize). GET checks the app's request and
 * says who is signed in; POST is Allow or Deny and answers with the address to
 * send the browser to.
 */

const params = z.object({
  response_type: z.string().max(40).optional(),
  client_id: z.string().max(500).optional(),
  redirect_uri: z.string().max(2000).optional(),
  code_challenge: z.string().max(200).optional(),
  code_challenge_method: z.string().max(20).optional(),
  scope: z.string().max(500).optional(),
  state: z.string().max(2000).optional(),
  resource: z.string().max(500).optional(),
});

async function check(req: NextRequest, p: AuthorizeParams) {
  try {
    return { ok: true as const, checked: await checkAuthorizeRequest(req, p) };
  } catch (e) {
    if (e instanceof RedirectableError) {
      return { ok: false as const, redirect: redirectWith(req, e.redirectUri, { error: e.code, error_description: e.message, state: e.state }) };
    }
    if (e instanceof OAuthError) throw new ApiError("bad_request", e.message);
    throw e;
  }
}

export const GET = route({ auth: "optional", query: params, allowAal1: true }, async ({ req, query, user, db }) => {
  const c = await check(req, query);
  if (!c.ok) return { error_redirect: c.redirect };
  const { checked } = c;
  const [access, ws] = user
    ? await Promise.all([db.rpc("mcp_my_access"), db.from("workspace_settings").select("name,require_mfa").eq("id", 1).maybeSingle()])
    : [null, null];
  const settings = (ws?.data ?? null) as { name: string | null; require_mfa: boolean } | null;
  return {
    app: {
      name: checked.client.client_name,
      // Where the browser goes back to; shown so people can spot a look-alike.
      redirect_host: redirectLabel(checked.redirectUri),
      local: isLoopback(checked.redirectUri),
      client_host: checked.client.kind === "cimd" ? new URL(checked.client.client_id).host : null,
    },
    requested: checked.scopes,
    scopes: OAUTH_SCOPES,
    signed_in: !!user,
    needs_two_step: !!user && user.aal !== "aal2" && (user.hasMfa || !!settings?.require_mfa),
    user: user ? { email: user.email, name: user.displayName } : null,
    workspace: settings?.name ?? null,
    access: access ? must(access) : null,
  };
});

const decide = params.extend({
  decision: z.enum(["allow", "deny"]),
  scopes: z.array(z.enum(OAUTH_SCOPES)).max(3).default(["read"]),
});

export const POST = route({ usage: "oauth_app_connected", body: decide }, async ({ req, body, user, db }) => {
  const c = await check(req, body);
  if (!c.ok) return { redirect: c.redirect };
  const { checked } = c;
  if (body.decision === "deny") {
    return { redirect: redirectWith(req, checked.redirectUri, { error: "access_denied", error_description: "The person didn't allow the connection", state: checked.state }) };
  }
  const access = must(await db.rpc("mcp_my_access")) as { allowed: boolean; read_only: boolean };
  if (!access.allowed) throw new ApiError("forbidden", "The AI connection is turned off for you in this workspace. Ask a workspace admin.");
  return { redirect: await approve(req, user.id, checked, body.scopes) };
});

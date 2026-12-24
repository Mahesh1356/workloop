import "server-only";
import { NextResponse } from "next/server";
import { OAUTH_CORS, OAuthError } from "./oauth";

/** JSON answer for the OAuth endpoints: no caching, open CORS. */
export function oauthJson(body: unknown, status = 200, extra?: Record<string, string>) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", Pragma: "no-cache", ...OAUTH_CORS, ...extra } });
}

/** An OAuth error as { error, error_description }. */
export function oauthError(e: unknown) {
  if (e instanceof OAuthError) {
    return oauthJson(
      { error: e.code, error_description: e.message },
      e.status,
      e.status === 401 ? { "WWW-Authenticate": 'Basic realm="workloop"' } : undefined,
    );
  }
  console.error("[oauth] failed", e);
  return oauthJson({ error: "server_error", error_description: "Something went wrong" }, 500);
}

export const corsPreflight = () => new Response(null, { status: 204, headers: OAUTH_CORS });

import { connection, type NextRequest } from "next/server";
import { OAuthError, readForm, tokenRequest } from "@/lib/server/oauth";
import { corsPreflight, oauthError, oauthJson } from "@/lib/server/oauth-http";
import { checkRateLimit, clientIp } from "@/lib/api/rate-limit";
import { ApiError } from "@/lib/api/errors";
import { createServiceClient } from "@/lib/server/supabase";
import { missingEnv } from "@/lib/server/env";

/** Token endpoint: a one-time code (with its PKCE verifier) or a refresh token for new tokens. */
export async function POST(req: NextRequest) {
  await connection();
  try {
    if (missingEnv().length) throw new OAuthError("temporarily_unavailable", "Workloop is not configured yet", 503);
    try {
      await checkRateLimit(createServiceClient(), "oauth_token", clientIp(req));
    } catch (e) {
      if (e instanceof ApiError) throw new OAuthError("slow_down", e.message, 429);
      throw e;
    }
    return oauthJson(await tokenRequest(req, await readForm(req)));
  } catch (e) {
    return oauthError(e);
  }
}
export const OPTIONS = corsPreflight;

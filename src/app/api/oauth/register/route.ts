import { connection, type NextRequest } from "next/server";
import { OAuthError, registerClient } from "@/lib/server/oauth";
import { corsPreflight, oauthError, oauthJson } from "@/lib/server/oauth-http";
import { checkRateLimit, clientIp } from "@/lib/api/rate-limit";
import { ApiError } from "@/lib/api/errors";
import { createServiceClient } from "@/lib/server/supabase";
import { missingEnv } from "@/lib/server/env";

/** Dynamic client registration (RFC 7591): an AI app tells Workloop its name and return addresses. */
export async function POST(req: NextRequest) {
  await connection();
  try {
    if (missingEnv().length) throw new OAuthError("temporarily_unavailable", "Workloop is not configured yet", 503);
    try {
      await checkRateLimit(createServiceClient(), "oauth_register", clientIp(req));
    } catch (e) {
      if (e instanceof ApiError) throw new OAuthError("slow_down", e.message, 429);
      throw e;
    }
    let body: unknown;
    try {
      const text = await req.text();
      if (text.length > 16_000) throw new Error("too large");
      body = JSON.parse(text);
    } catch {
      throw new OAuthError("invalid_client_metadata", "Send the app's details as JSON");
    }
    return oauthJson(await registerClient(body), 201);
  } catch (e) {
    return oauthError(e);
  }
}
export const OPTIONS = corsPreflight;

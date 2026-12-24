import { connection, type NextRequest } from "next/server";
import { authorizationServerMetadata } from "@/lib/server/oauth";
import { corsPreflight, oauthJson } from "@/lib/server/oauth-http";

/** Authorization server metadata (RFC 8414) for "Sign in with Workloop" (AI apps). */
export async function GET(req: NextRequest) {
  await connection();
  return oauthJson(authorizationServerMetadata(req), 200, { "Cache-Control": "public, max-age=300" });
}
export const OPTIONS = corsPreflight;

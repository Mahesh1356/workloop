import { connection, type NextRequest } from "next/server";
import { protectedResourceMetadata } from "@/lib/server/oauth";
import { corsPreflight, oauthJson } from "@/lib/server/oauth-http";

/** Protected resource metadata for /api/mcp (RFC 9728): where AI apps sign in. */
export async function GET(req: NextRequest) {
  await connection();
  return oauthJson(protectedResourceMetadata(req), 200, { "Cache-Control": "public, max-age=300" });
}
export const OPTIONS = corsPreflight;

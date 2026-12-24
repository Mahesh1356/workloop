import { connection, type NextRequest } from "next/server";
import { readForm, revokeRequest } from "@/lib/server/oauth";
import { corsPreflight, oauthError, oauthJson } from "@/lib/server/oauth-http";

/** Token revocation (RFC 7009): the app disconnects itself. */
export async function POST(req: NextRequest) {
  await connection();
  try {
    await revokeRequest(req, await readForm(req));
    return oauthJson({});
  } catch (e) {
    return oauthError(e);
  }
}
export const OPTIONS = corsPreflight;

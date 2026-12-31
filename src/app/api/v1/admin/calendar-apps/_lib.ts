import "server-only";
import type { NextRequest } from "next/server";
import { loadApps } from "@/lib/server/calendar/store";
import { redirectUri } from "../../calendar/_lib";

/** What Settings › Meetings shows: never the client secret, only whether one is saved. */
export async function publicApps(req: NextRequest) {
  return Promise.all(
    (await loadApps()).map(async (a) => ({
      provider: a.provider,
      enabled: a.enabled,
      client_id: a.client_id,
      tenant_id: a.tenant_id,
      has_secret: !!a.secret,
      version: a.version,
      redirect_uri: await redirectUri(req, a.provider),
    })),
  );
}

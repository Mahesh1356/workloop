import "server-only";
import type { NextRequest } from "next/server";
import { loadApps } from "@/lib/server/calendar/store";
import { createServiceClient } from "@/lib/server/supabase";
import { redirectUri } from "../../calendar/_lib";

/** What Settings › Meetings shows: never a secret or key, only whether one is saved, plus sync health. */
export async function publicApps(req: NextRequest) {
  const [apps, { data: sync, error }] = await Promise.all([loadApps(), createServiceClient().from("calendar_sync").select("provider,source,error")]);
  if (error) throw error;
  return Promise.all(
    apps.map(async (a) => {
      const rows = (sync ?? []).filter((r) => r.provider === a.provider);
      return {
        provider: a.provider,
        enabled: a.enabled,
        client_id: a.client_id,
        tenant_id: a.tenant_id,
        has_secret: !!a.secret,
        version: a.version,
        redirect_uri: await redirectUri(req, a.provider),
        org_enabled: a.org_enabled,
        service_account_email: a.service_account?.client_email ?? null,
        org_domains: a.org_domains,
        sync: { members: rows.length, company: rows.filter((r) => r.source === "org").length, problems: rows.filter((r) => r.error).length },
      };
    }),
  );
}

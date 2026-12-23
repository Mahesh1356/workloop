import "server-only";
import type { NextRequest } from "next/server";
import { publicOrigin } from "@/app/api/v1/integrations/_lib/github";
import { loadApp, type Provider } from "@/lib/server/chat-apps/store";
import { slackManifest } from "@/lib/server/chat-apps/slack";

export const PROVIDERS: Provider[] = ["slack", "teams", "intercom"];

/** What the settings page sees: never the secrets themselves, only whether each is saved. */
export async function publicView(req: NextRequest, provider: Provider) {
  const app = await loadApp(provider);
  const origin = await publicOrigin(req);
  const request_url = `${origin}/api/v1/integrations/${provider}`;
  const has = Object.fromEntries(Object.entries(app.secrets).map(([k, v]) => [k, !!v]));
  return {
    provider,
    enabled: app.enabled,
    config: app.config,
    has,
    version: app.version,
    last_event_at: app.last_event_at,
    request_url,
    public_https: origin.startsWith("https://") && !/localhost|127\.0\.0\.1/.test(origin),
    ...(provider === "slack" ? { manifest: slackManifest(request_url, new URL(origin).hostname) } : {}),
  };
}

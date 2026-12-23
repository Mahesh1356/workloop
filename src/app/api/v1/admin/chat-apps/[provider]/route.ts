import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, badRequest } from "@/lib/api/errors";
import { loadApp, saveApp, type Provider } from "@/lib/server/chat-apps/store";
import { ChatError } from "@/lib/server/chat-apps/act-as";
import { slackApi } from "@/lib/server/chat-apps/slack";
import { botToken } from "@/lib/server/chat-apps/teams";
import { intercomApi, type Region } from "@/lib/server/chat-apps/intercom";
import { publicView } from "../_lib";

const params = z.object({ provider: z.enum(["slack", "teams", "intercom"]) });
const key = z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{1,5}$/, "Project keys are 2 to 6 letters or digits").nullable();
const secret = z.string().trim().max(500);
const guid = z.string().trim().regex(/^[0-9a-fA-F-]{36}$/, "That doesn't look like an id from Azure (36 characters with dashes)");

const body = z.object({
  version: z.number().int().min(0),
  enabled: z.boolean().optional(),
  default_project: key.optional(),
  // Slack
  signing_secret: secret.optional(),
  bot_token: secret.optional(),
  // Teams
  app_id: guid.optional(),
  tenant_id: guid.or(z.literal("")).optional(),
  app_password: secret.optional(),
  // Intercom
  access_token: secret.optional(),
  client_secret: secret.optional(),
  region: z.enum(["us", "eu", "au"]).optional(),
});

/** Save a chat app's settings. New secrets are checked with the provider before anything is saved. */
export const PATCH = route({ perm: "settings.manage", params, body }, async ({ req, user, params: p, body: b }) => {
  const provider = p.provider as Provider;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const current = (await loadApp(provider)) as { secrets: Record<string, any>; config: Record<string, any> };
  const config: Record<string, unknown> = {};
  const secrets: Record<string, string | undefined> = {};
  if (b.default_project !== undefined) config.default_project = b.default_project;

  try {
    if (provider === "slack") {
      secrets.signing_secret = b.signing_secret;
      secrets.bot_token = b.bot_token;
      const token = b.bot_token ?? current.secrets.bot_token;
      if (b.bot_token !== undefined && b.bot_token) {
        if (!b.bot_token.startsWith("xoxb-")) throw new ChatError("The bot token starts with xoxb-. Copy the Bot User OAuth Token from OAuth & Permissions.");
        const who = await slackApi<{ team_id?: string; team?: string }>(b.bot_token, "auth.test");
        config.team_id = who.team_id ?? null;
        config.team_name = who.team ?? null;
      }
      if (b.enabled && (!token || !(b.signing_secret ?? current.secrets.signing_secret))) throw new ChatError("Save the signing secret and the bot token before turning Slack on.");
    }
    if (provider === "teams") {
      if (b.app_id !== undefined) config.app_id = b.app_id.toLowerCase();
      if (b.tenant_id !== undefined) config.tenant_id = b.tenant_id ? b.tenant_id.toLowerCase() : null;
      secrets.app_password = b.app_password;
      const appId = (config.app_id as string | undefined) ?? current.config.app_id;
      const password = b.app_password ?? current.secrets.app_password;
      const tenant = config.tenant_id !== undefined ? (config.tenant_id as string | null) : current.config.tenant_id;
      if ((b.app_password || b.app_id || b.tenant_id !== undefined) && appId && password) await botToken(appId, password, tenant);
      if (b.enabled && (!appId || !password)) throw new ChatError("Save the Microsoft App ID and client secret before turning Teams on.");
    }
    if (provider === "intercom") {
      if (b.region) config.region = b.region;
      secrets.access_token = b.access_token;
      secrets.client_secret = b.client_secret;
      const token = b.access_token ?? current.secrets.access_token;
      const region = (b.region ?? current.config.region ?? "us") as Region;
      if ((b.access_token || b.region) && token) {
        const me = await intercomApi<{ id?: string; app?: { id_code?: string; name?: string } }>(token, region, "/me");
        config.admin_id = me.id ? String(me.id) : null;
        config.app_id = me.app?.id_code ?? null;
        config.app_name = me.app?.name ?? null;
      }
      if (b.enabled && (!token || !(b.client_secret ?? current.secrets.client_secret))) throw new ChatError("Save the access token and the client secret before turning Intercom on.");
    }
  } catch (e) {
    if (e instanceof ChatError) throw badRequest(e.message);
    throw e;
  }

  const r = await saveApp(provider, { enabled: b.enabled, config: config as never, secrets: secrets as never }, user.id, b.version);
  if (r === "conflict") throw new ApiError("version_conflict", "Someone else saved these settings meanwhile. Reload and try again.");
  return { app: await publicView(req, provider) };
});

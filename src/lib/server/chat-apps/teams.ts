import "server-only";
import { decodeProtectedHeader, importJWK, jwtVerify, type JWK } from "jose";
import { ChatError } from "./act-as";
import { testHooksOn } from "@/lib/server/env";

/** Outside production, tests can stand in for the Bot Framework (keys, tokens and the connector) with a local fake. */
const testApi = () => (testHooksOn() ? process.env.WORKLOOP_TEST_TEAMS_API : undefined);

/**
 * Microsoft Teams bot (Azure Bot, bring your own), per learn.microsoft.com
 * "Authenticate requests with the Bot Connector API" (Dec 2026):
 *  - Incoming requests carry "Authorization: Bearer <JWT>". Keys come from the OpenID
 *    document at https://login.botframework.com/v1/.well-known/openidconfiguration (refresh at
 *    least daily). Issuer must be https://api.botframework.com, audience the bot's app id,
 *    5 minutes clock skew, RS256, and the token's serviceUrl claim must equal the activity's
 *    serviceUrl. A key's endorsements must include the activity's channelId.
 *  - Outgoing calls use a client-credentials token for scope https://api.botframework.com/.default,
 *    from login.microsoftonline.com/<tenant id> (single-tenant bots; multi-tenant creation ended
 *    July 31, 2025) or /botframework.com for older multi-tenant bots.
 */
const OPENID = "https://login.botframework.com/v1/.well-known/openidconfiguration";
const ISSUER = "https://api.botframework.com";

type KeySet = { at: number; keys: (JWK & { kid?: string; endorsements?: string[] })[] };
let keyCache: KeySet | null = null;

async function botKeys(force = false): Promise<KeySet["keys"]> {
  if (!force && !testApi() && keyCache && Date.now() - keyCache.at < 12 * 3600_000) return keyCache.keys;
  if (testApi()) {
    const jwks = (await (await fetch(`${testApi()}/keys`, { signal: AbortSignal.timeout(8000) })).json()) as { keys?: KeySet["keys"] };
    keyCache = { at: Date.now(), keys: jwks.keys ?? [] };
    return keyCache.keys;
  }
  const cfg = (await (await fetch(OPENID, { signal: AbortSignal.timeout(8000) })).json()) as { jwks_uri?: string };
  if (!cfg.jwks_uri || !new URL(cfg.jwks_uri).hostname.endsWith(".botframework.com")) throw new Error("Bad Bot Framework OpenID document");
  const jwks = (await (await fetch(cfg.jwks_uri, { signal: AbortSignal.timeout(8000) })).json()) as { keys?: KeySet["keys"] };
  keyCache = { at: Date.now(), keys: jwks.keys ?? [] };
  return keyCache.keys;
}

/** Teams sends activities only from Microsoft's own connector hosts. */
export function allowedServiceUrl(serviceUrl: unknown): serviceUrl is string {
  if (typeof serviceUrl !== "string") return false;
  if (testApi() && serviceUrl.startsWith(testApi()!)) return true;
  try {
    const u = new URL(serviceUrl);
    const h = u.hostname.toLowerCase();
    return u.protocol === "https:" && (h === "smba.trafficmanager.net" || h.endsWith(".botframework.com") || h.endsWith(".teams.microsoft.com") || h.endsWith(".teams.microsoft.us"));
  } catch {
    return false;
  }
}

export type Activity = {
  type: string;
  name?: string;
  id?: string;
  channelId?: string;
  serviceUrl?: string;
  text?: string;
  from?: { id: string; name?: string; aadObjectId?: string };
  conversation?: { id: string; conversationType?: string; tenantId?: string };
  recipient?: { id: string; name?: string };
  value?: Record<string, unknown>;
  channelData?: { tenant?: { id?: string }; team?: { id?: string; name?: string }; channel?: { id?: string; name?: string }; eventType?: string };
  replyToId?: string;
  membersAdded?: { id?: string }[];
};

/** Throws when the request didn't come from the Bot Connector for this bot. */
export async function verifyTeams(authorization: string | null, activity: Activity, appId: string | undefined, tenantId?: string | null): Promise<void> {
  if (!appId) throw new ChatError("Teams isn't set up");
  const token = /^Bearer\s+(\S+)$/i.exec(authorization ?? "")?.[1];
  if (!token) throw new ChatError("Missing token");
  const { kid, alg } = decodeProtectedHeader(token);
  if (alg !== "RS256") throw new ChatError("Unexpected token algorithm");
  let jwk = (await botKeys()).find((k) => k.kid === kid);
  if (!jwk) jwk = (await botKeys(true)).find((k) => k.kid === kid);
  if (!jwk) throw new ChatError("Unknown signing key");
  if (Array.isArray(jwk.endorsements) && activity.channelId && !jwk.endorsements.includes(activity.channelId)) throw new ChatError("Key isn't endorsed for this channel");
  const { endorsements: _e, ...pub } = jwk;
  void _e;
  const key = await importJWK(pub, "RS256");
  const { payload } = await jwtVerify(token, key, { issuer: ISSUER, audience: appId, clockTolerance: 300, algorithms: ["RS256"] });
  if (payload.serviceUrl !== activity.serviceUrl) throw new ChatError("serviceUrl doesn't match");
  if (!allowedServiceUrl(activity.serviceUrl)) throw new ChatError("Unexpected serviceUrl");
  const tenant = activity.conversation?.tenantId ?? activity.channelData?.tenant?.id;
  if (tenantId && tenant && tenant !== tenantId) throw new ChatError("This bot only works in its own Microsoft 365 organization");
}

let tokenCache: { key: string; token: string; until: number } | null = null;

/** A token for calling the Bot Connector as the bot. */
export async function botToken(appId: string, password: string, tenantId?: string | null): Promise<string> {
  if (testApi()) return "test-bot-token";
  const cacheKey = `${appId}:${tenantId ?? ""}`;
  if (tokenCache && tokenCache.key === cacheKey && tokenCache.until > Date.now() + 60_000) return tokenCache.token;
  const tenant = tenantId?.trim() || "botframework.com";
  if (!/^[A-Za-z0-9.-]{1,64}$/.test(tenant)) throw new ChatError("The tenant id doesn't look right.");
  const res = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: appId, client_secret: password, scope: "https://api.botframework.com/.default" }),
    signal: AbortSignal.timeout(8000),
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string; error?: string };
  if (!res.ok || !json.access_token) {
    throw new ChatError(`Microsoft refused the app id and secret (${json.error ?? res.status}). Check the Microsoft App ID, client secret and tenant id.`);
  }
  tokenCache = { key: cacheKey, token: json.access_token, until: Date.now() + (json.expires_in ?? 3600) * 1000 };
  return json.access_token;
}

async function connector<T>(token: string, serviceUrl: string, path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  if (!allowedServiceUrl(serviceUrl)) throw new ChatError("Unexpected serviceUrl");
  const url = new URL(path.replace(/^\//, ""), serviceUrl.endsWith("/") ? serviceUrl : `${serviceUrl}/`);
  const res = await fetch(url, {
    method: init?.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, ...(init?.body ? { "Content-Type": "application/json" } : {}) },
    body: init?.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new ChatError(`Teams answered ${res.status}`);
  return (await res.json().catch(() => ({}))) as T;
}

/** The sender's email (Teams gives it to bots through the conversation's member list). */
export async function memberEmail(token: string, a: Activity): Promise<string | null> {
  if (!a.serviceUrl || !a.conversation?.id || !a.from?.id) return null;
  const m = await connector<{ email?: string; userPrincipalName?: string }>(
    token,
    a.serviceUrl,
    `v3/conversations/${encodeURIComponent(a.conversation.id)}/members/${encodeURIComponent(a.from.id)}`,
  );
  return m.email || m.userPrincipalName || null;
}

export async function reply(token: string, a: Activity, activity: Record<string, unknown>) {
  if (!a.serviceUrl || !a.conversation?.id) return;
  const path = `v3/conversations/${encodeURIComponent(a.conversation.id)}/activities${a.id ? `/${encodeURIComponent(a.id)}` : ""}`;
  await connector(token, a.serviceUrl, path, {
    method: "POST",
    body: { type: "message", from: a.recipient, recipient: a.from, conversation: a.conversation, replyToId: a.id, ...activity },
  });
}

/** Text of a message with the bot's own @mention removed. */
export function commandText(a: Activity): string {
  return (a.text ?? "").replace(/<at>[^<]*<\/at>/gi, " ").replace(/&nbsp;/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export function ticketCard(t: { key: string; title?: string; status?: string | null; assignee?: string | null; url: string; private?: boolean; project?: string }) {
  const facts = t.private ? [] : [
    ...(t.status ? [{ title: "Status", value: t.status }] : []),
    ...(t.assignee ? [{ title: "Assignee", value: t.assignee }] : []),
    ...(t.project ? [{ title: "Project", value: t.project }] : []),
  ];
  return {
    $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
    type: "AdaptiveCard",
    version: "1.4",
    body: [
      { type: "TextBlock", text: t.private ? `${t.key} (private project)` : `${t.key} ${t.title ?? ""}`, weight: "Bolder", wrap: true },
      ...(facts.length ? [{ type: "FactSet", facts }] : []),
    ],
    actions: [{ type: "Action.OpenUrl", title: "Open in Workloop", url: t.url }],
  };
}

export const TEAMS_HELP =
  "**Workloop in Teams**\n\n" +
  "- Mention me with **create KEY title**, for example *@Workloop create WL Fix the login page*. Without a key I use the default project.\n" +
  "- Mention me with **form** to see the forms you can fill, or **form bug** to find one by name.\n" +
  "- On any message, choose **More actions (…) → Create Workloop ticket**.\n" +
  "- Paste a Workloop ticket link and Teams shows a preview.";

/** manifest.json for the Teams app package (schema 1.17). */
export function teamsManifest(appId: string, appUrl: string, defaultProject: string | null) {
  const host = new URL(appUrl).hostname;
  return {
    $schema: "https://developer.microsoft.com/en-us/json-schemas/teams/v1.17/MicrosoftTeams.schema.json",
    manifestVersion: "1.17",
    version: "1.1.0",
    id: appId,
    developer: { name: "Workloop", websiteUrl: appUrl, privacyUrl: appUrl, termsOfUseUrl: appUrl },
    name: { short: "Workloop", full: "Workloop" },
    description: {
      short: "Create and preview Workloop tickets",
      full: "Create Workloop tickets from Teams messages or by mentioning the bot, and see a preview when someone pastes a ticket link.",
    },
    icons: { color: "color.png", outline: "outline.png" },
    accentColor: "#18181B",
    bots: [
      {
        botId: appId,
        scopes: ["personal", "team", "groupChat"],
        supportsFiles: false,
        isNotificationOnly: false,
        commandLists: [
          {
            scopes: ["personal", "team", "groupChat"],
            commands: [
              { title: "create", description: "create KEY title: make a ticket" },
              { title: "form", description: "form [name]: fill a Workloop form" },
              { title: "help", description: "What I can do" },
            ],
          },
        ],
      },
    ],
    composeExtensions: [
      {
        botId: appId,
        commands: [
          {
            id: "createTicket",
            type: "action",
            title: "Create Workloop ticket",
            description: "Turn this message into a ticket",
            context: ["message"],
            fetchTask: false,
            parameters: [
              { name: "title", title: "Title", description: "Leave empty to use the message's first line", inputType: "text" },
              { name: "project", title: "Project key", description: "For example WL", inputType: "text", ...(defaultProject ? { value: defaultProject } : {}) },
            ],
          },
        ],
        messageHandlers: [{ type: "link", value: { domains: [host] } }],
      },
    ],
    permissions: ["identity"],
    validDomains: [host],
  };
}

/** Post a new message to a conversation the bot was added to (proactive message). */
export async function postToConversation(token: string, serviceUrl: string, conversationId: string, activity: Record<string, unknown>) {
  return connector<{ id?: string }>(token, serviceUrl, `v3/conversations/${encodeURIComponent(conversationId)}/activities`, {
    method: "POST",
    body: { type: "message", ...activity },
  });
}

/** Reply in the thread of the card a button was pressed on (or of the message, when there's no card). */
export async function replyInThread(token: string, a: Activity & { replyToId?: string }, activity: Record<string, unknown>) {
  if (!a.serviceUrl || !a.conversation?.id) return;
  const to = a.replyToId ?? a.id;
  const path = `v3/conversations/${encodeURIComponent(a.conversation.id)}/activities${to ? `/${encodeURIComponent(to)}` : ""}`;
  await connector(token, a.serviceUrl, path, { method: "POST", body: { type: "message", from: a.recipient, conversation: a.conversation, replyToId: to, ...activity } });
}

/** Where a Teams activity happened, for "Send to Teams": the channel (not one thread in it), and a readable name. */
export function conversationOf(a: Activity & { channelData?: { team?: { name?: string }; channel?: { name?: string } } }) {
  if (!a.conversation?.id || !a.serviceUrl) return null;
  const id = a.conversation.id.split(";messageid=")[0]!;
  const type = a.conversation.conversationType;
  const kind = type === "personal" ? "personal" : type === "groupChat" ? "groupChat" : "channel";
  const team = a.channelData?.team?.name;
  const channel = a.channelData?.channel?.name;
  const name =
    kind === "personal" ? `Chat with ${a.from?.name ?? "someone"}` : kind === "groupChat" ? "Group chat" : [team, channel ?? (team ? "General" : null)].filter(Boolean).join(" › ") || "Teams channel";
  return { id, kind, name: name.slice(0, 200), serviceUrl: a.serviceUrl, tenantId: a.conversation.tenantId ?? a.channelData?.tenant?.id ?? null };
}

/** Every channel of a team the bot was added to, with names ("General" has none in Teams). */
export async function teamChannels(token: string, serviceUrl: string, teamId: string): Promise<{ id: string; name: string }[]> {
  const r = await connector<{ conversations?: { id: string; name?: string | null }[] }>(token, serviceUrl, `v3/teams/${encodeURIComponent(teamId)}/conversations`);
  return (r.conversations ?? []).map((c) => ({ id: c.id, name: c.name || "General" }));
}

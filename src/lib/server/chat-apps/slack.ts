import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { ChatError } from "./act-as";
import { testHooksOn } from "@/lib/server/env";

/**
 * Slack, checked against docs.slack.dev (Dec 2026):
 *  - Requests are signed: X-Slack-Signature = "v0=" + hex HMAC-SHA256(signing secret, "v0:" + X-Slack-Request-Timestamp + ":" + raw body).
 *    Reject timestamps more than 5 minutes from now.
 *  - Slash commands and interactivity arrive as application/x-www-form-urlencoded (interactivity in a "payload" field);
 *    events as JSON. Slack waits 3 seconds for the HTTP answer; later answers go to response_url.
 *  - link_shared events carry unfurl_id + source, which chat.unfurl accepts instead of channel + ts.
 */
export function verifySlack(secret: string | undefined, raw: string, ts: string | null, sig: string | null, now = Date.now()): boolean {
  if (!secret || !ts || !sig || !/^\d+$/.test(ts)) return false;
  if (Math.abs(now / 1000 - Number(ts)) > 300) return false;
  const want = `v0=${createHmac("sha256", secret).update(`v0:${ts}:${raw}`).digest("hex")}`;
  return want.length === sig.length && timingSafeEqual(Buffer.from(want), Buffer.from(sig));
}

/** Outside production, tests can point Slack calls at a local fake. */
const testBase = () => (testHooksOn() ? process.env.WORKLOOP_TEST_SLACK_API : undefined);

/** Calls a Slack Web API method with the bot token (form encoded; objects sent as JSON strings). */
export async function slackApi<T = Record<string, unknown>>(token: string | undefined, method: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!token) throw new ChatError("The Slack bot token isn't saved in Workloop yet.");
  const form = new URLSearchParams();
  for (const [k, v] of Object.entries(args)) if (v !== undefined && v !== null) form.set(k, typeof v === "string" ? v : JSON.stringify(v));
  const res = await fetch(`${testBase() ?? "https://slack.com/api"}/${method}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/x-www-form-urlencoded; charset=utf-8" },
    body: form.toString(),
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string } & T;
  if (!res.ok || !json.ok) throw new ChatError(`Slack said ${json.error ?? res.status} for ${method}`);
  return json;
}

/** Posts to a slash command's or shortcut's response_url (only Slack's own hosts). */
export async function slackRespond(responseUrl: string | undefined, message: Record<string, unknown>) {
  if (!responseUrl) return;
  const u = new URL(responseUrl);
  const fake = testBase() && responseUrl.startsWith(testBase()!);
  if (!fake && (u.protocol !== "https:" || !(u.hostname === "hooks.slack.com" || u.hostname === "hooks.slack-gov.com"))) return;
  await fetch(u, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(message), signal: AbortSignal.timeout(8000) });
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const CALLBACK = { messageShortcut: "workloop_create_ticket", globalShortcut: "workloop_create_ticket_global", modal: "workloop_ticket_modal" } as const;

/** The modal for a new ticket. Metadata carries where to answer (Slack returns it untouched, and the request is signed). */
export function ticketModal(o: { title?: string; description?: string; project?: string | null; meta: Record<string, unknown> }) {
  return {
    type: "modal",
    callback_id: CALLBACK.modal,
    title: { type: "plain_text", text: "New Workloop ticket" },
    submit: { type: "plain_text", text: "Create" },
    close: { type: "plain_text", text: "Cancel" },
    private_metadata: JSON.stringify(o.meta).slice(0, 3000),
    blocks: [
      {
        type: "input",
        block_id: "project",
        label: { type: "plain_text", text: "Project key" },
        element: { type: "plain_text_input", action_id: "v", ...(o.project ? { initial_value: o.project } : {}), placeholder: { type: "plain_text", text: "For example WL" }, max_length: 6 },
      },
      {
        type: "input",
        block_id: "title",
        label: { type: "plain_text", text: "Title" },
        element: { type: "plain_text_input", action_id: "v", ...(o.title ? { initial_value: o.title.slice(0, 200) } : {}), max_length: 200 },
      },
      {
        type: "input",
        block_id: "description",
        optional: true,
        label: { type: "plain_text", text: "Description" },
        element: { type: "plain_text_input", action_id: "v", multiline: true, ...(o.description ? { initial_value: o.description.slice(0, 2900) } : {}) },
      },
    ],
  };
}

/** The ready-made app manifest to paste into "Create New App → From an app manifest". */
export function slackManifest(requestUrl: string, appHost: string) {
  return {
    display_information: { name: "Workloop", description: "Create and preview Workloop tickets, and fill Workloop forms", background_color: "#0c0c0e" },
    features: {
      bot_user: { display_name: "Workloop", always_online: false },
      slash_commands: [{ command: "/workloop", url: requestUrl, description: "Create a Workloop ticket or fill a form", usage_hint: "[KEY] title | form [name]", should_escape: false }],
      shortcuts: [
        { name: "Create Workloop ticket", type: "message", callback_id: CALLBACK.messageShortcut, description: "Turn this message into a ticket" },
        { name: "Create Workloop ticket", type: "global", callback_id: CALLBACK.globalShortcut, description: "Open the new ticket form" },
      ],
      unfurl_domains: [appHost],
    },
    oauth_config: { scopes: { bot: ["commands", "chat:write", "chat:write.public", "channels:read", "groups:read", "links:read", "links:write", "users:read", "users:read.email"] } },
    settings: {
      event_subscriptions: { request_url: requestUrl, bot_events: ["link_shared"] },
      interactivity: { is_enabled: true, request_url: requestUrl },
      org_deploy_enabled: false,
      socket_mode_enabled: false,
      token_rotation_enabled: false,
    },
  };
}

/** Plain-words help for /workloop. */
export const SLACK_HELP = [
  "*Workloop in Slack*",
  "• `/workloop KEY Fix the login page` creates a ticket in project KEY.",
  "• `/workloop Fix the login page` uses the default project.",
  "• `/workloop` on its own opens a new ticket window.",
  "• `/workloop form` lists the forms you can fill. `/workloop form bug` finds forms by name.",
  "• On any message, choose *More actions (⋯) → Create Workloop ticket*.",
  "• Paste a Workloop ticket link and Slack shows its title and status.",
].join("\n");

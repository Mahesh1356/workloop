/**
 * Turns a queued Workloop event into the request body each chat app expects.
 * Formats checked against the official docs (Dec 2026):
 *  - Slack incoming webhooks: POST JSON { text, blocks? }; reply is plain "ok".
 *  - Microsoft Teams Workflows ("When a Teams webhook request is received"):
 *    { type: "message", attachments: [{ contentType: "application/vnd.microsoft.card.adaptive", content: AdaptiveCard }] }.
 *  - Discord execute webhook: { content?, embeds? (max 10), username, allowed_mentions }; content max 2000,
 *    embed title max 256, description max 4096; 204 without ?wait.
 *  - Google Chat incoming webhooks: POST "application/json; charset=UTF-8" { text, thread?: { threadKey } }
 *    with messageReplyOption=REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD to keep one thread per ticket.
 */

import { testHooksOn } from "@/lib/server/env";

export type ChannelKind = "slack" | "teams" | "discord" | "google_chat" | "webhook";

export const EVENTS = [
  { key: "ticket.created", label: "Ticket created", scope: "project" },
  { key: "ticket.status_changed", label: "Status changed", scope: "project" },
  { key: "ticket.assigned", label: "Ticket assigned", scope: "project" },
  { key: "ticket.updated", label: "Ticket changed (any field)", scope: "project" },
  { key: "ticket.deleted", label: "Ticket deleted", scope: "project" },
  { key: "comment.created", label: "New comment", scope: "project" },
  { key: "sprint.started", label: "Sprint started", scope: "project" },
  { key: "sprint.completed", label: "Sprint completed", scope: "project" },
  { key: "doc.created", label: "Doc created", scope: "space" },
] as const;
export type EventKey = (typeof EVENTS)[number]["key"];
export const PROJECT_EVENTS = EVENTS.filter((e) => e.scope === "project").map((e) => e.key);
export const SPACE_EVENTS = EVENTS.filter((e) => e.scope === "space").map((e) => e.key);

type Ticket = {
  key: string; title: string; status?: string | null; assignee?: string | null; priority?: string | null; path: string;
  id?: string; number?: number; type?: string | null; reporter?: string | null; labels?: string[]; due_date?: string | null;
  start_date?: string | null; story_points?: number | null; sprint?: string | null; parent?: string | null; status_category?: string | null;
};
export type EventPayload = {
  event: string;
  actor?: string;
  at?: string;
  project?: { key: string; name: string };
  ticket?: Ticket;
  from_status?: string | null;
  /** ticket.updated: the fields that changed (title, description, status, assignee, priority, due_date…). */
  changes?: string[];
  comment?: string;
  sprint?: { name: string; goal?: string | null; ends?: string | null; tickets?: number; done?: number; path: string };
  space?: { id: string; name: string };
  doc?: { title: string; path: string };
  /** automation.message: a flow's own message (title is the ticket or the flow). */
  message?: string;
  title?: string;
  flow?: { id: string; name: string };
  test?: boolean;
};

export type Message = { title: string; body: string; url: string | null; threadKey: string | null };

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Plain words for one event, shared by every chat app. */
export function describe(p: EventPayload, appUrl: string): Message {
  const who = p.actor ?? "Someone";
  const link = (path?: string) => {
    if (!path) return null;
    try {
      return new URL(path, appUrl).toString();
    } catch {
      return null; // a bad app address must not stop the message itself
    }
  };
  const t = p.ticket;
  const where = p.project ? ` in ${p.project.name}` : "";
  switch (p.event) {
    case "ticket.created":
      return { title: `${t!.key} ${t!.title}`, body: `${who} created a ticket${where}.${t!.assignee ? ` Assigned to ${t!.assignee}.` : ""}`, url: link(t!.path), threadKey: t!.key };
    case "ticket.status_changed":
      return {
        title: `${t!.key} ${t!.title}`,
        body: `${who} moved it from ${p.from_status ?? "no status"} to ${t!.status ?? "no status"}.`,
        url: link(t!.path),
        threadKey: t!.key,
      };
    case "ticket.assigned":
      return { title: `${t!.key} ${t!.title}`, body: `${who} assigned it to ${t!.assignee ?? "someone"}.`, url: link(t!.path), threadKey: t!.key };
    case "ticket.updated": {
      const what = (p.changes ?? []).map((c) => c.replace(/_/g, " "));
      const list = what.length > 1 ? `${what.slice(0, -1).join(", ")} and ${what[what.length - 1]}` : (what[0] ?? "details");
      return { title: `${t!.key} ${t!.title}`, body: `${who} changed the ${list}.`, url: link(t!.path), threadKey: t!.key };
    }
    case "ticket.deleted":
      return { title: `${t!.key} ${t!.title}`, body: `${who} moved it to the trash.`, url: null, threadKey: t!.key };
    case "comment.created":
      return { title: `${t!.key} ${t!.title}`, body: `${who} commented: ${cut(p.comment ?? "", 300)}`, url: link(t!.path), threadKey: t!.key };
    case "sprint.started": {
      const s = p.sprint!;
      return { title: `Sprint started: ${s.name}`, body: `${who} started ${s.name}${where} with ${s.tickets ?? 0} tickets.${s.goal ? ` Goal: ${s.goal}` : ""}`, url: link(s.path), threadKey: null };
    }
    case "sprint.completed": {
      const s = p.sprint!;
      return { title: `Sprint completed: ${s.name}`, body: `${who} completed ${s.name}${where}: ${s.done ?? 0} of ${s.tickets ?? 0} tickets done.`, url: link(s.path), threadKey: null };
    }
    case "automation.message":
      return { title: t ? `${t.key} ${t.title}` : (p.title ?? p.flow?.name ?? "Workloop"), body: p.message ?? "", url: link(t?.path), threadKey: t?.key ?? null };
    case "doc.created":
      return { title: p.doc!.title, body: `${who} created a doc in ${p.space?.name ?? "a docs space"}.`, url: link(p.doc!.path), threadKey: null };
    default:
      return { title: "Workloop test message", body: "This channel is connected. Workloop notifications will appear here.", url: appUrl, threadKey: null };
  }
}

/** Escape Slack/Google Chat control characters (&, <, >) in text we didn't write. */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export type Built = { body: string; contentType: string; query?: Record<string, string> };

export function build(kind: Exclude<ChannelKind, "webhook">, m: Message): Built {
  const json = (v: unknown) => JSON.stringify(v);
  switch (kind) {
    case "slack": {
      const title = m.url ? `<${m.url}|${esc(m.title)}>` : `*${esc(m.title)}*`;
      const text = `${title}\n${esc(m.body)}`;
      return {
        contentType: "application/json",
        body: json({ text, blocks: [{ type: "section", text: { type: "mrkdwn", text: cut(text, 3000) } }] }),
      };
    }
    case "google_chat": {
      const title = m.url ? `<${m.url}|${esc(m.title)}>` : `*${esc(m.title)}*`;
      return {
        contentType: "application/json; charset=UTF-8",
        body: json({ text: cut(`${title}\n${esc(m.body)}`, 4000), ...(m.threadKey ? { thread: { threadKey: `workloop-${m.threadKey}` } } : {}) }),
        query: m.threadKey ? { messageReplyOption: "REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD" } : undefined,
      };
    }
    case "discord":
      return {
        contentType: "application/json",
        body: json({
          username: "Workloop",
          allowed_mentions: { parse: [] },
          embeds: [{ title: cut(m.title, 256), description: cut(m.body, 4096), ...(m.url ? { url: m.url } : {}), color: 0x18181b }],
        }),
      };
    case "teams":
      return {
        contentType: "application/json",
        body: json({
          type: "message",
          attachments: [
            {
              contentType: "application/vnd.microsoft.card.adaptive",
              content: {
                $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
                type: "AdaptiveCard",
                version: "1.4",
                body: [
                  { type: "TextBlock", text: m.title, weight: "Bolder", wrap: true },
                  { type: "TextBlock", text: m.body, wrap: true, spacing: "Small" },
                ],
                ...(m.url ? { actions: [{ type: "Action.OpenUrl", title: "Open in Workloop", url: m.url }] } : {}),
              },
            },
          ],
        }),
      };
  }
}

/** Generic webhook body: the event as data, links made absolute. */
export function webhookBody(id: string, p: EventPayload, appUrl: string): string {
  const abs = <T extends { path?: string }>(o?: T) => (o ? { ...o, url: o.path ? new URL(o.path, appUrl).toString() : undefined } : undefined);
  const { event, actor, at, test, ...data } = p;
  return JSON.stringify({
    id,
    event,
    created_at: at ?? new Date().toISOString(),
    actor: actor ?? null,
    test: test ?? false,
    data: { ...data, ticket: abs(data.ticket), sprint: abs(data.sprint), doc: abs(data.doc) },
  });
}

/** Where each kind's URL must point. The generic webhook takes any public https address. */
export function checkUrl(kind: ChannelKind, raw: string): { ok: true; url: URL } | { ok: false; message: string } {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, message: "That isn't a valid web address." };
  }
  // Plain http only to this machine, and only with test hooks on (npm run dev or CI).
  const localHttp = kind === "webhook" && url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname) && testHooksOn();
  if (url.protocol !== "https:" && !localHttp) return { ok: false, message: "The address must start with https://." };
  if (url.username || url.password) return { ok: false, message: "The address can't contain a user name or password." };
  const h = url.hostname.toLowerCase();
  const p = url.pathname;
  const bad = (app: string, example: string) => ({ ok: false as const, message: `That doesn't look like a ${app} webhook address (${example}).` });
  switch (kind) {
    case "slack":
      if (!["hooks.slack.com", "hooks.slack-gov.com"].includes(h) || !p.startsWith("/services/")) return bad("Slack", "https://hooks.slack.com/services/…");
      break;
    case "discord":
      if (!["discord.com", "discordapp.com", "ptb.discord.com", "canary.discord.com"].includes(h) || !/^\/api\/(v\d+\/)?webhooks\/\d+\/[\w-]+\/?$/.test(p))
        return bad("Discord", "https://discord.com/api/webhooks/…");
      break;
    case "google_chat":
      if (h !== "chat.googleapis.com" || !/^\/v1\/spaces\/[^/]+\/messages$/.test(p) || !url.searchParams.get("key") || !url.searchParams.get("token"))
        return bad("Google Chat", "https://chat.googleapis.com/v1/spaces/…/messages?key=…&token=…");
      break;
    case "teams":
      if (!/(\.logic\.azure\.com|\.powerplatform\.com|\.powerautomate\.com|\.azure-apihub\.net)$/.test(h)) return bad("Microsoft Teams Workflows", "the link the Workflows app gives you");
      break;
    case "webhook":
      break;
  }
  return { ok: true, url };
}

/** A short label to show instead of the secret URL. */
export function urlHint(url: URL): string {
  const tail = url.pathname.replace(/\/+$/, "").split("/").pop() ?? "";
  return cut(`${url.hostname}/…${tail.slice(-4)}`, 120);
}

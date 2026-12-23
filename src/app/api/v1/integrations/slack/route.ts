import { after } from "next/server";
import { route } from "@/lib/api/route";
import { ApiError, unauthorized } from "@/lib/api/errors";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { loadApp, touchApp } from "@/lib/server/chat-apps/store";
import { ChatError, asPerson, parseTicketRef, personByEmail, ticketPreview } from "@/lib/server/chat-apps/act-as";
import { CALLBACK, SLACK_HELP, esc, slackApi, slackRespond, ticketModal, verifySlack } from "@/lib/server/chat-apps/slack";

/* eslint-disable @typescript-eslint/no-explicit-any */

const MAX_BODY = 1_000_000;
const json = (b: unknown) => Response.json(b, { headers: { "Cache-Control": "no-store" } });
const later = (fn: () => Promise<void>) =>
  after(() => fn().catch((e) => console.error("[slack]", e instanceof ChatError ? e.message : e)));
const friendly = (e: unknown) => (e instanceof ChatError ? e.message : "Something went wrong in Workloop. Try again in a moment.");

/**
 * One request URL for the Workloop Slack app: slash command, shortcuts and modals
 * (form encoded) and the Events API (JSON). Every request must carry Slack's signature.
 */
export const POST = route({ auth: "public" }, async ({ req, db, ip }) => {
  await checkRateLimit(db, "webhook", `ip:${ip}`);
  if (Number(req.headers.get("content-length") ?? "0") > MAX_BODY) throw new ApiError("payload_too_large", "Payload is too large");
  const raw = await req.text();
  const ct = req.headers.get("content-type") ?? "";
  const app = await loadApp("slack");

  // Slack checks the Events URL while you create the app, before Workloop has the signing secret.
  if (ct.includes("application/json")) {
    let body: any;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new ApiError("bad_request", "Invalid JSON");
    }
    if (body?.type === "url_verification" && typeof body.challenge === "string" && !app.secrets.signing_secret) {
      return json({ challenge: body.challenge.slice(0, 200) });
    }
  }

  if (!verifySlack(app.secrets.signing_secret, raw, req.headers.get("x-slack-request-timestamp"), req.headers.get("x-slack-signature"))) {
    throw unauthorized("Slack signature doesn't match. Check the signing secret in Workloop's Slack settings.");
  }

  if (ct.includes("application/json")) {
    const body = JSON.parse(raw);
    if (body.type === "url_verification") return json({ challenge: String(body.challenge ?? "").slice(0, 200) });
    if (!app.enabled) return json({ ok: true });
    if (app.config.team_id && body.team_id && body.team_id !== app.config.team_id) throw unauthorized("Unknown Slack workspace");
    if (body.type === "event_callback" && body.event?.type === "link_shared") later(() => unfurl(app.secrets.bot_token, body.event));
    void touchApp("slack");
    return json({ ok: true });
  }

  const form = new URLSearchParams(raw);
  if (!app.enabled) return json({ response_type: "ephemeral", text: "Workloop's Slack app is turned off. Ask a Workloop admin to turn it on." });
  const team = form.get("team_id") ?? (form.get("payload") ? JSON.parse(form.get("payload")!).team?.id : null);
  if (app.config.team_id && team && team !== app.config.team_id) throw unauthorized("Unknown Slack workspace");
  void touchApp("slack");
  const token = app.secrets.bot_token;
  const defaultProject = app.config.default_project ?? null;

  // Slash command: /workloop [KEY] title
  if (form.get("command")) {
    const text = (form.get("text") ?? "").trim();
    const userId = form.get("user_id") ?? "";
    const responseUrl = form.get("response_url") ?? undefined;
    if (/^(help|\?)$/i.test(text)) return json({ response_type: "ephemeral", text: SLACK_HELP });
    if (!text) {
      await slackApi(token, "views.open", {
        trigger_id: form.get("trigger_id"),
        view: ticketModal({ project: defaultProject, meta: { channel: form.get("channel_id"), user: userId } }),
      });
      return new Response(null, { status: 200 });
    }
    const k = /^([A-Za-z][A-Za-z0-9]{1,5})\s+([\s\S]+)$/.exec(text);
    const isKey = !!k && k[1] === k[1].toUpperCase();
    const project = isKey ? k![1] : defaultProject;
    const title = isKey ? k![2] : text;
    if (!project) return json({ response_type: "ephemeral", text: "Start with a project key, like `/workloop WL Fix the login page`. (No default project is set.)" });
    later(async () => {
      try {
        const t = await createAs(token, userId, project, title, null);
        await slackRespond(responseUrl, { response_type: "in_channel", text: `<@${userId}> created <${t.url}|${esc(t.key)} ${esc(t.title)}>` });
      } catch (e) {
        await slackRespond(responseUrl, { response_type: "ephemeral", text: `Couldn't create the ticket: ${friendly(e)}` });
      }
    });
    return json({ response_type: "ephemeral", text: `Creating a ticket in ${project}…` });
  }

  const payload = JSON.parse(form.get("payload") ?? "{}");
  // Shortcuts open the form (trigger_id lasts 3 seconds, so this happens now).
  if ((payload.type === "message_action" && payload.callback_id === CALLBACK.messageShortcut) || (payload.type === "shortcut" && payload.callback_id === CALLBACK.globalShortcut)) {
    const msg = payload.message;
    let permalink: string | null = null;
    if (msg?.ts && payload.channel?.id) {
      permalink = await slackApi<{ permalink: string }>(token, "chat.getPermalink", { channel: payload.channel.id, message_ts: msg.ts })
        .then((r) => r.permalink)
        .catch(() => null);
    }
    const text: string = msg?.text ?? "";
    const firstLine = text.split("\n").find((l) => l.trim())?.trim() ?? "";
    await slackApi(token, "views.open", {
      trigger_id: payload.trigger_id,
      view: ticketModal({
        project: defaultProject,
        title: firstLine.replace(/<([^|>]+)\|([^>]+)>/g, "$2").slice(0, 200),
        description: [text, permalink ? `From Slack: ${permalink}` : null].filter(Boolean).join("\n\n"),
        meta: { channel: payload.channel?.id ?? null, user: payload.user?.id, response_url: payload.response_url ?? null },
      }),
    });
    return new Response(null, { status: 200 });
  }

  if (payload.type === "view_submission" && payload.view?.callback_id === CALLBACK.modal) {
    const v = payload.view.state?.values ?? {};
    const project = String(v.project?.v?.value ?? "").trim().toUpperCase();
    const title = String(v.title?.v?.value ?? "").trim();
    const description = v.description?.v?.value ?? null;
    if (!/^[A-Z][A-Z0-9]{1,5}$/.test(project)) return json({ response_action: "errors", errors: { project: "Enter a project key, like WL." } });
    if (!title) return json({ response_action: "errors", errors: { title: "Give the ticket a title." } });
    let meta: { channel?: string | null; user?: string; response_url?: string | null } = {};
    try {
      meta = JSON.parse(payload.view.private_metadata || "{}");
    } catch {
      /* ignore */
    }
    const userId = payload.user?.id ?? meta.user ?? "";
    later(async () => {
      let text: string;
      try {
        const t = await createAs(token, userId, project, title, description);
        text = `Created <${t.url}|${esc(t.key)} ${esc(t.title)}>`;
      } catch (e) {
        text = `Couldn't create the ticket: ${friendly(e)}`;
      }
      if (meta.response_url) await slackRespond(meta.response_url, { response_type: "ephemeral", text });
      else if (meta.channel) await slackApi(token, "chat.postEphemeral", { channel: meta.channel, user: userId, text }).catch(() => slackApi(token, "chat.postMessage", { channel: userId, text }));
      else await slackApi(token, "chat.postMessage", { channel: userId, text });
    });
    return json({ response_action: "clear" });
  }

  return new Response(null, { status: 200 });
});

async function createAs(token: string | undefined, slackUserId: string, project: string, title: string, description: string | null) {
  const info = await slackApi<{ user?: { profile?: { email?: string } } }>(token, "users.info", { user: slackUserId });
  const person = await personByEmail(info.user?.profile?.email);
  const as = await asPerson(person, "slack");
  return as.createTicket(project, title, description);
}

async function unfurl(token: string | undefined, event: any) {
  const unfurls: Record<string, unknown> = {};
  for (const l of (event.links ?? []).slice(0, 5)) {
    const ref = typeof l.url === "string" ? parseTicketRef(l.url) : null;
    if (!ref) continue;
    const t = await ticketPreview(ref.key, ref.number);
    if (!t) continue;
    const head = t.private ? `*<${t.url}|${t.key}>* (private project)` : `*<${t.url}|${esc(t.key)} ${esc(t.title ?? "")}>*`;
    const facts = t.private ? [] : [t.status && `Status: ${esc(t.status)}`, t.assignee && `Assignee: ${esc(t.assignee)}`, `Project: ${esc(t.project ?? "")}`].filter(Boolean);
    unfurls[l.url] = {
      blocks: [
        { type: "section", text: { type: "mrkdwn", text: head } },
        ...(facts.length ? [{ type: "context", elements: [{ type: "mrkdwn", text: facts.join("  ·  ") }] }] : []),
      ],
    };
  }
  if (!Object.keys(unfurls).length) return;
  await slackApi(token, "chat.unfurl", { unfurl_id: event.unfurl_id, source: event.source, unfurls });
}

import { after } from "next/server";
import { route } from "@/lib/api/route";
import { ApiError, unauthorized } from "@/lib/api/errors";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { loadApp, touchApp } from "@/lib/server/chat-apps/store";
import { ChatError, asPerson, parseTicketRef, personByEmail, ticketPreview } from "@/lib/server/chat-apps/act-as";
import { CALLBACK, SLACK_HELP, esc, slackApi, slackRespond, ticketModal, verifySlack } from "@/lib/server/chat-apps/slack";
import {
  SLACK_FORM,
  answersFromSlack,
  fillableForms,
  fillerFor,
  fitsChat,
  formLinkUrl,
  loadOpenForm,
  saveChatResponse,
  sentNote,
  slackFormList,
  slackFormModal,
  slackSentText,
} from "@/lib/server/chat-apps/form-chat";
import { checkAnswers, formFields } from "@/lib/shared/forms";

type SlackEventBody = { type?: string; challenge?: unknown; team_id?: string; event?: SlackLinkEvent };
type SlackLinkEvent = { type?: string; unfurl_id?: string; source?: string; links?: { url?: unknown }[] };
type SlackView = { callback_id?: string; private_metadata?: string; blocks?: { type?: string; block_id?: string }[]; state?: { values?: Record<string, { v?: { value?: string; selected_option?: { value: string } | null; selected_options?: { value: string }[]; selected_date?: string | null } }> } };
type SlackPayload = {
  type?: string;
  callback_id?: string;
  trigger_id?: string;
  response_url?: string;
  team?: { id?: string };
  user?: { id?: string; name?: string };
  channel?: { id?: string };
  container?: { channel_id?: string; message_ts?: string };
  message?: { ts?: string; thread_ts?: string; text?: string };
  actions?: { action_id?: string; value?: unknown }[];
  view?: SlackView;
};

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
    let body: SlackEventBody;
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
    const body = JSON.parse(raw) as SlackEventBody;
    if (body.type === "url_verification") return json({ challenge: String(body.challenge ?? "").slice(0, 200) });
    if (!app.enabled) return json({ ok: true });
    if (app.config.team_id && body.team_id && body.team_id !== app.config.team_id) throw unauthorized("Unknown Slack workspace");
    if (body.type === "event_callback" && body.event?.type === "link_shared") later(() => unfurl(app.secrets.bot_token, body.event!));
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
    // `/workloop form [name]` (FORM in capitals followed by a title is a project key, not this).
    const formCmd = /^forms?(?:\s+([\s\S]*))?$/i.exec(text);
    if (formCmd && !/^FORMS?\s/.test(text)) {
      const search = (formCmd[1] ?? "").trim().slice(0, 80);
      try {
        const person = await slackPerson(token, userId);
        const forms = await fillableForms(person, search);
        // One exact match opens straight away (the trigger lasts 3 seconds).
        const exact = search ? forms.filter((f) => f.title.toLowerCase() === search.toLowerCase()) : [];
        const only = exact.length === 1 ? exact[0] : search && forms.length === 1 ? forms[0] : null;
        if (only && fitsChat(formFields.parse(only.fields)).ok) {
          const picked = await loadOpenForm(only.id);
          await slackApi(token, "views.open", {
            trigger_id: form.get("trigger_id"),
            view: slackFormModal(picked, { form: picked.id, channel: form.get("channel_id"), user: userId }),
          });
          return new Response(null, { status: 200 });
        }
        return json(await slackFormList(forms, search));
      } catch (e) {
        return json({ response_type: "ephemeral", text: `Couldn't list forms: ${friendly(e)}` });
      }
    }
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

  const payload = JSON.parse(form.get("payload") ?? "{}") as SlackPayload;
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

  // "Fill form" on a posted form, or "Fill" in the /workloop form list: open the form's window now.
  if (payload.type === "block_actions") {
    const action = (payload.actions ?? [])[0];
    if (action?.action_id !== SLACK_FORM.fill) return new Response(null, { status: 200 });
    const userId = payload.user?.id ?? "";
    try {
      const form = await loadOpenForm(String(action.value ?? ""));
      const fit = fitsChat(formFields.parse(form.fields));
      if (!fit.ok) throw new ChatError(`${fit.reason} ${await formLinkUrl(form.slug)}`);
      const email = await slackEmail(token, userId);
      await fillerFor(form, email, payload.user?.name ?? "Slack user");
      const root = payload.message?.thread_ts ?? payload.message?.ts ?? payload.container?.message_ts ?? null;
      await slackApi(token, "views.open", {
        trigger_id: payload.trigger_id,
        view: slackFormModal(form, { form: form.id, channel: payload.channel?.id ?? payload.container?.channel_id ?? null, ts: root, user: userId }),
      });
    } catch (e) {
      const text = `Couldn't open the form: ${friendly(e)}`;
      if (payload.response_url) await slackRespond(payload.response_url, { response_type: "ephemeral", replace_original: false, text });
      else await slackApi(token, "chat.postMessage", { channel: userId, text }).catch(() => undefined);
    }
    return new Response(null, { status: 200 });
  }

  if (payload.type === "view_submission" && payload.view?.callback_id === SLACK_FORM.modal) {
    let meta: { form?: string; channel?: string | null; ts?: string | null; user?: string } = {};
    try {
      meta = JSON.parse(payload.view.private_metadata || "{}");
    } catch {
      /* ignore */
    }
    const userId = payload.user?.id ?? meta.user ?? "";
    let form;
    try {
      form = await loadOpenForm(String(meta.form ?? ""));
    } catch (e) {
      return json({ response_action: "errors", errors: { [firstBlock(payload.view)]: friendly(e) } });
    }
    const fields = formFields.parse(form.fields);
    const raw = answersFromSlack(fields, payload.view.state?.values ?? {});
    const checked = checkAnswers(fields, raw);
    if (!checked.ok) return json({ response_action: "errors", errors: checked.errors });
    later(async () => {
      const tell = (text: string) => privately(token, meta.channel ?? null, userId, text);
      try {
        const email = await slackEmail(token, userId);
        const filler = await fillerFor(form, email, payload.user?.name ?? "Slack user");
        const saved = await saveChatResponse(form, raw, filler, "slack", { userId, channel: meta.channel ?? null, team: payload.team?.id ?? null });
        if (meta.channel && meta.ts) {
          await slackApi(token, "chat.postMessage", { channel: meta.channel, thread_ts: meta.ts, text: slackSentText(form, userId, saved), unfurl_links: false });
        } else {
          await tell(`${sentNote(saved)}${saved.ticket ? ` <${saved.ticket.url}|Open ${esc(saved.ticket.key)}>` : ""}`);
        }
      } catch (e) {
        await tell(`Couldn't send your response to "${esc(form.title)}": ${friendly(e)}`);
      }
    });
    return json({ response_action: "clear" });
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

async function slackEmail(token: string | undefined, slackUserId: string) {
  const info = await slackApi<{ user?: { profile?: { email?: string } } }>(token, "users.info", { user: slackUserId });
  return info.user?.profile?.email ?? null;
}

async function slackPerson(token: string | undefined, slackUserId: string) {
  return personByEmail(await slackEmail(token, slackUserId));
}

/** A note only this person sees: in the channel when Workloop can post there, else a direct message. */
async function privately(token: string | undefined, channel: string | null, user: string, text: string) {
  if (channel) {
    const ok = await slackApi(token, "chat.postEphemeral", { channel, user, text }).then(
      () => true,
      () => false,
    );
    if (ok) return;
  }
  await slackApi(token, "chat.postMessage", { channel: user, text }).catch(() => undefined);
}

/** Slack shows window errors next to an input block; this is the first one. */
function firstBlock(view: SlackView | undefined): string {
  return (view?.blocks ?? []).find((b) => b.type === "input")?.block_id ?? "form";
}

async function createAs(token: string | undefined, slackUserId: string, project: string, title: string, description: string | null) {
  const person = await slackPerson(token, slackUserId);
  const as = await asPerson(person, "slack");
  return as.createTicket(project, title, description);
}

async function unfurl(token: string | undefined, event: SlackLinkEvent) {
  const unfurls: Record<string, unknown> = {};
  for (const l of (event.links ?? []).slice(0, 5)) {
    const ref = typeof l.url === "string" ? parseTicketRef(l.url) : null;
    if (!ref) continue;
    const t = await ticketPreview(ref.key, ref.number);
    if (!t) continue;
    const head = t.private ? `*<${t.url}|${t.key}>* (private project)` : `*<${t.url}|${esc(t.key)} ${esc(t.title ?? "")}>*`;
    const facts = t.private ? [] : [t.status && `Status: ${esc(t.status)}`, t.assignee && `Assignee: ${esc(t.assignee)}`, `Project: ${esc(t.project ?? "")}`].filter(Boolean);
    unfurls[l.url as string] = {
      blocks: [
        { type: "section", text: { type: "mrkdwn", text: head } },
        ...(facts.length ? [{ type: "context", elements: [{ type: "mrkdwn", text: facts.join("  ·  ") }] }] : []),
      ],
    };
  }
  if (!Object.keys(unfurls).length) return;
  await slackApi(token, "chat.unfurl", { unfurl_id: event.unfurl_id, source: event.source, unfurls });
}

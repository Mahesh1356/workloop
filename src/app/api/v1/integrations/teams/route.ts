import { after } from "next/server";
import { route } from "@/lib/api/route";
import { ApiError, unauthorized } from "@/lib/api/errors";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { loadApp, touchApp, type ChatApp } from "@/lib/server/chat-apps/store";
import { ChatError, asPerson, parseTicketRef, personByEmail, ticketPreview } from "@/lib/server/chat-apps/act-as";
import {
  TEAMS_HELP,
  botToken,
  commandText,
  conversationOf,
  memberEmail,
  reply,
  replyInThread,
  teamChannels,
  ticketCard,
  verifyTeams,
  type Activity,
} from "@/lib/server/chat-apps/teams";
import {
  ChatFieldErrors,
  answersFromTeams,
  fillableForms,
  fillerFor,
  fitsChat,
  formLinkUrl,
  loadOpenForm,
  rememberTeamsConversation,
  saveChatResponse,
  sentNote,
  teamsFormCard,
  teamsFormListCard,
  teamsSentText,
} from "@/lib/server/chat-apps/form-chat";
import { formFields } from "@/lib/shared/forms";
import { noteText } from "@/lib/server/chat-apps/intercom";

type InvokeValue = {
  url?: unknown;
  commandId?: string;
  messagePayload?: { body?: { content?: string }; linkToMessage?: unknown };
  data?: Record<string, unknown> & { project?: unknown; title?: unknown; form?: unknown; wl?: string };
};

const MAX_BODY = 1_000_000;
const friendly = (e: unknown) => (e instanceof ChatError ? e.message : "Something went wrong in Workloop. Try again in a moment.");

/**
 * Messaging endpoint for a workspace's own Azure Bot. Every request carries a Bot Connector
 * token, checked before anything is read or done.
 */
export const POST = route({ auth: "public" }, async ({ req, db, ip }) => {
  await checkRateLimit(db, "webhook", `ip:${ip}`);
  if (Number(req.headers.get("content-length") ?? "0") > MAX_BODY) throw new ApiError("payload_too_large", "Payload is too large");
  const app = await loadApp("teams");
  let activity: Activity;
  try {
    activity = JSON.parse(await req.text());
  } catch {
    throw new ApiError("bad_request", "Invalid JSON");
  }
  try {
    await verifyTeams(req.headers.get("authorization"), activity, app.config.app_id ?? undefined, app.config.tenant_id);
  } catch (e) {
    throw unauthorized(e instanceof ChatError ? e.message : "Token check failed");
  }
  void touchApp("teams");

  if (activity.type === "invoke") return Response.json(await invoke(app, activity));
  if (app.enabled && (activity.type === "message" || activity.type === "conversationUpdate" || activity.type === "installationUpdate")) {
    // Remember where the bot is, so "Send to Teams" on a form can offer these chats and channels.
    after(() => remember(app, activity).catch((e) => console.error("[teams] remember", e)));
  }
  if (activity.type === "message" && app.enabled) {
    after(() => onMessage(app, activity).catch((e) => console.error("[teams]", e instanceof ChatError ? e.message : e)));
  }
  return new Response(null, { status: 200 });
});

async function personFor(app: ChatApp<"teams">, a: Activity) {
  const token = await botToken(app.config.app_id!, app.secrets.app_password ?? "", app.config.tenant_id);
  const email = await memberEmail(token, a);
  return { token, person: await personByEmail(email) };
}

function splitKey(text: string, fallback: string | null) {
  const k = /^([A-Z][A-Z0-9]{1,5})\s+([\s\S]+)$/.exec(text.trim());
  return k ? { project: k[1], title: k[2].trim() } : { project: fallback, title: text.trim() };
}

async function remember(app: ChatApp<"teams">, a: Activity) {
  const here = conversationOf(a);
  if (here && here.kind !== "personal") await rememberTeamsConversation(here);
  const added = (a.membersAdded ?? []).some((m) => m?.id && m.id === a.recipient?.id);
  const teamId = a.channelData?.team?.id;
  if (added && teamId && a.serviceUrl) {
    const token = await botToken(app.config.app_id!, app.secrets.app_password ?? "", app.config.tenant_id);
    const team = a.channelData?.team?.name;
    for (const c of await teamChannels(token, a.serviceUrl, teamId)) {
      await rememberTeamsConversation({ id: c.id, kind: "channel", name: [team, c.name].filter(Boolean).join(" › ").slice(0, 200), serviceUrl: a.serviceUrl, tenantId: here?.tenantId ?? null });
    }
  }
}

async function onMessage(app: ChatApp<"teams">, a: Activity) {
  const text = commandText(a);
  const token = await botToken(app.config.app_id!, app.secrets.app_password ?? "", app.config.tenant_id);
  const f = /^forms?\b\s*([\s\S]*)$/i.exec(text);
  if (f) {
    const search = f[1].trim().slice(0, 80);
    try {
      const { person } = await personFor(app, a);
      const forms = await fillableForms(person, search);
      await reply(token, a, { attachments: [{ contentType: "application/vnd.microsoft.card.adaptive", content: await teamsFormListCard(forms, search) }] });
    } catch (e) {
      await reply(token, a, { text: `Couldn't list forms: ${friendly(e)}` });
    }
    return;
  }
  const m = /^(create|new)\b\s*([\s\S]*)$/i.exec(text);
  if (!m) {
    await reply(token, a, { text: TEAMS_HELP, textFormat: "markdown" });
    return;
  }
  const { project, title } = splitKey(m[2], app.config.default_project ?? null);
  if (!project || !title) {
    await reply(token, a, { text: "Write it like **create WL Fix the login page**. No default project is set, so start with a project key.", textFormat: "markdown" });
    return;
  }
  try {
    const { person } = await personFor(app, a);
    const t = await (await asPerson(person, "teams")).createTicket(project, title, null);
    await reply(token, a, {
      attachments: [{ contentType: "application/vnd.microsoft.card.adaptive", content: ticketCard({ key: t.key, title: t.title, url: t.url, status: "Created" }) }],
    });
  } catch (e) {
    await reply(token, a, { text: `Couldn't create the ticket: ${friendly(e)}` });
  }
}

async function invoke(app: ChatApp<"teams">, a: Activity): Promise<unknown> {
  const v = (a.value ?? {}) as InvokeValue;
  if (a.name === "composeExtension/queryLink") {
    const ref = typeof v.url === "string" ? parseTicketRef(v.url) : null;
    const t = ref && app.enabled ? await ticketPreview(ref.key, ref.number) : null;
    if (!t) return {};
    const title = t.private ? `${t.key} (private project)` : `${t.key} ${t.title ?? ""}`;
    return {
      composeExtension: {
        type: "result",
        attachmentLayout: "list",
        attachments: [
          {
            contentType: "application/vnd.microsoft.card.adaptive",
            content: ticketCard({ ...t }),
            preview: { contentType: "application/vnd.microsoft.card.thumbnail", content: { title, text: t.private ? "" : [t.status, t.assignee].filter(Boolean).join(" · ") } },
          },
        ],
      },
    };
  }
  if (a.name === "composeExtension/submitAction" && v.commandId === "createTicket") {
    if (!app.enabled) return { task: { type: "message", value: "Workloop's Teams app is turned off. Ask a Workloop admin to turn it on." } };
    const message = noteText(v.messagePayload?.body?.content ?? "");
    const project = String(v.data?.project ?? app.config.default_project ?? "").trim().toUpperCase();
    const firstLine = message.split("\n").find((l: string) => l.trim())?.trim() ?? "";
    const title = String(v.data?.title ?? "").trim() || firstLine.slice(0, 200);
    if (!project) return { task: { type: "message", value: "Enter a project key, like WL." } };
    if (!title) return { task: { type: "message", value: "Give the ticket a title." } };
    try {
      const { person } = await personFor(app, a);
      const link = typeof v.messagePayload?.linkToMessage === "string" ? v.messagePayload.linkToMessage : null;
      const description = [message, link ? `From Teams: ${link}` : null].filter(Boolean).join("\n\n");
      const t = await (await asPerson(person, "teams")).createTicket(project, title, description);
      return { task: { type: "message", value: `Created ${t.key}: ${t.title}. ${t.url}` } };
    } catch (e) {
      return { task: { type: "message", value: `Couldn't create the ticket: ${friendly(e)}` } };
    }
  }
  if (a.name === "task/fetch" && v.data?.wl === "fill_form") {
    if (!app.enabled) return taskMessage("Workloop's Teams app is turned off. Ask a Workloop admin to turn it on.");
    try {
      const form = await loadOpenForm(String(v.data.form ?? ""));
      const fit = fitsChat(formFields.parse(form.fields));
      if (!fit.ok) return taskMessage(`${fit.reason} ${await formLinkUrl(form.slug)}`);
      const { email } = await teamsEmail(app, a);
      await fillerFor(form, email, a.from?.name ?? "Teams user");
      return taskCard(form.title, teamsFormCard(form));
    } catch (e) {
      return taskMessage(`Couldn't open the form: ${friendly(e)}`);
    }
  }
  if (a.name === "task/submit" && v.data?.wl === "submit_form") {
    if (!app.enabled) return taskMessage("Workloop's Teams app is turned off. Ask a Workloop admin to turn it on.");
    let form;
    try {
      form = await loadOpenForm(String(v.data.form ?? ""));
    } catch (e) {
      return taskMessage(friendly(e));
    }
    const raw = answersFromTeams(formFields.parse(form.fields), v.data);
    try {
      const { token, email } = await teamsEmail(app, a);
      const filler = await fillerFor(form, email, a.from?.name ?? "Teams user");
      const where = conversationOf(a);
      const saved = await saveChatResponse(form, raw, filler, "teams", { userId: a.from?.aadObjectId ?? a.from?.id ?? "", channel: where?.name ?? null, team: a.channelData?.team?.id ?? null });
      // The whole chat sees who sent it and the ticket it became, under the card that was pressed.
      if (where && where.kind !== "personal") {
        await replyInThread(token, a, { text: teamsSentText(form, filler.name, saved), textFormat: "markdown" }).catch((e) => console.error("[teams] thread reply", e));
      }
      return taskMessage(sentNote(saved));
    } catch (e) {
      if (e instanceof ChatFieldErrors) return taskCard(form.title, teamsFormCard(form, { values: v.data, errors: e.errors }));
      return taskMessage(`Couldn't send your response: ${friendly(e)}`);
    }
  }
  return {};
}

async function teamsEmail(app: ChatApp<"teams">, a: Activity) {
  const token = await botToken(app.config.app_id!, app.secrets.app_password ?? "", app.config.tenant_id);
  let email: string | null = null;
  try {
    email = await memberEmail(token, a);
  } catch {
    /* a guest or someone outside the team: only public forms */
  }
  return { token, email };
}

const taskMessage = (value: string) => ({ task: { type: "message", value: value.slice(0, 500) } });
const taskCard = (title: string, card: unknown) => ({
  task: { type: "continue", value: { title: title.slice(0, 64), width: "medium", height: "large", card: { contentType: "application/vnd.microsoft.card.adaptive", content: card } } },
});

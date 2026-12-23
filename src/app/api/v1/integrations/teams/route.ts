import { after } from "next/server";
import { route } from "@/lib/api/route";
import { ApiError, unauthorized } from "@/lib/api/errors";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { loadApp, touchApp, type ChatApp } from "@/lib/server/chat-apps/store";
import { ChatError, asPerson, parseTicketRef, personByEmail, ticketPreview } from "@/lib/server/chat-apps/act-as";
import { TEAMS_HELP, botToken, commandText, memberEmail, reply, ticketCard, verifyTeams, type Activity } from "@/lib/server/chat-apps/teams";
import { noteText } from "@/lib/server/chat-apps/intercom";

/* eslint-disable @typescript-eslint/no-explicit-any */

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

async function onMessage(app: ChatApp<"teams">, a: Activity) {
  const text = commandText(a);
  const token = await botToken(app.config.app_id!, app.secrets.app_password ?? "", app.config.tenant_id);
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
  const v = (a.value ?? {}) as any;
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
  return {};
}

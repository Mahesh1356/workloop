import { z } from "zod";
import { route } from "@/lib/api/route";
import { badRequest, conflict } from "@/lib/api/errors";
import { formParams, loadManagedForm } from "../../_lib/forms";
import { loadApp } from "@/lib/server/chat-apps/store";
import { slackApi } from "@/lib/server/chat-apps/slack";
import { botToken, postToConversation } from "@/lib/server/chat-apps/teams";
import { ChatError } from "@/lib/server/chat-apps/act-as";
import { formLinkUrl, slackFormMessage, teamsFormMessageCard } from "@/lib/server/chat-apps/form-chat";

const body = z.object({
  provider: z.enum(["slack", "teams"]),
  channel: z.string().min(1).max(300),
  message: z.string().max(500).optional().nullable(),
});

/** Post a form to a Slack or Teams channel with a "Fill form" button. Only the form's managers can. */
export const POST = route({ usage: "form_sent", params: formParams, body, limit: "invite" }, async ({ db, params, body, user, service }) => {
  const form = await loadManagedForm(db, params.id, user);
  if (form.deleted_at) throw badRequest("This form is in the trash.");
  if (!form.published_at) throw conflict("Publish this form before sending it.");
  if (!form.accepting) throw conflict("Turn on \"Accepting responses\" before sending this form.");
  const link = await formLinkUrl(form.slug);
  const intro = body.message?.trim() || null;
  try {
    if (body.provider === "slack") {
      const app = await loadApp("slack");
      if (!app.enabled || !app.secrets.bot_token) throw badRequest("Slack isn't connected. An admin can connect it in Settings › Chat apps.");
      const msg = slackFormMessage(form, link, intro);
      const r = await slackApi<{ ts: string; channel: string }>(app.secrets.bot_token, "chat.postMessage", { channel: body.channel, ...msg, unfurl_links: false });
      const permalink = await slackApi<{ permalink: string }>(app.secrets.bot_token, "chat.getPermalink", { channel: r.channel, message_ts: r.ts })
        .then((p) => p.permalink)
        .catch(() => null);
      return { sent: true, provider: "slack", url: permalink };
    }
    const app = await loadApp("teams");
    if (!app.enabled || !app.config.app_id) throw badRequest("Teams isn't connected. An admin can connect it in Settings › Chat apps.");
    const { data: target } = await service()
      .from("chat_conversations")
      .select("conversation_id,service_url,name")
      .eq("provider", "teams")
      .eq("conversation_id", body.channel)
      .maybeSingle();
    if (!target) throw badRequest("Workloop isn't in that Teams channel. Add the Workloop app to the team or chat first.");
    const token = await botToken(app.config.app_id, app.secrets.app_password ?? "", app.config.tenant_id);
    await postToConversation(token, target.service_url, target.conversation_id, {
      attachments: [{ contentType: "application/vnd.microsoft.card.adaptive", content: teamsFormMessageCard(form, link, intro) }],
    });
    return { sent: true, provider: "teams", url: null };
  } catch (e) {
    if (e instanceof ChatError) {
      const m = e.message;
      if (/not_in_channel|channel_not_found/.test(m)) throw badRequest("Workloop can't post in that channel. In Slack, add the Workloop app to the channel, then try again.");
      if (/missing_scope/.test(m)) throw badRequest("Workloop's Slack app needs new permissions to post there. Ask an admin to reinstall it from Settings › Chat apps.");
      throw badRequest(`Couldn't send the form: ${m}`);
    }
    throw e;
  }
});

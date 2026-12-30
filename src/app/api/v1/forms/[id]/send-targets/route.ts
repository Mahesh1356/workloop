import { z } from "zod";
import { route } from "@/lib/api/route";
import { badRequest } from "@/lib/api/errors";
import { formParams, loadManagedForm } from "../../_lib/forms";
import { loadApp } from "@/lib/server/chat-apps/store";
import { slackApi } from "@/lib/server/chat-apps/slack";
import { ChatError } from "@/lib/server/chat-apps/act-as";

export type SendTarget = { id: string; name: string; private: boolean };

/**
 * Where a form's manager can post it: Slack channels the Workloop app can see, or the
 * Teams channels and group chats the Workloop bot has been added to.
 */
export const GET = route(
  { params: formParams, query: z.object({ provider: z.enum(["slack", "teams"]) }) },
  async ({ db, params, query, user, service }) => {
    await loadManagedForm(db, params.id, user);
    if (query.provider === "slack") {
      const app = await loadApp("slack");
      if (!app.enabled || !app.secrets.bot_token) return { connected: false, targets: [] as SendTarget[] };
      const targets: SendTarget[] = [];
      let cursor: string | undefined;
      try {
        for (let page = 0; page < 5; page++) {
          const r = await slackApi<{ channels?: { id: string; name: string; is_private?: boolean; is_member?: boolean }[]; response_metadata?: { next_cursor?: string } }>(app.secrets.bot_token, "conversations.list", {
            types: "public_channel,private_channel",
            exclude_archived: "true",
            limit: "200",
            cursor,
          });
          for (const c of r.channels ?? []) if (!c.is_private || c.is_member) targets.push({ id: c.id, name: c.name, private: !!c.is_private });
          cursor = r.response_metadata?.next_cursor || undefined;
          if (!cursor) break;
        }
      } catch (e) {
        if (e instanceof ChatError && /missing_scope/.test(e.message)) {
          throw badRequest("Workloop's Slack app needs new permissions to list channels. Ask an admin to reinstall it from Settings › Chat apps.");
        }
        throw e;
      }
      targets.sort((a, b) => a.name.localeCompare(b.name));
      return { connected: true, targets };
    }
    const app = await loadApp("teams");
    if (!app.enabled || !app.config.app_id) return { connected: false, targets: [] as SendTarget[] };
    const { data } = await service()
      .from("chat_conversations")
      .select("conversation_id,name,kind")
      .eq("provider", "teams")
      .neq("kind", "personal")
      .order("name")
      .limit(500);
    return { connected: true, targets: (data ?? []).map((c) => ({ id: c.conversation_id, name: c.name, private: c.kind === "groupChat" })) };
  },
);

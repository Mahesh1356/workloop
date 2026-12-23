import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { loadApp } from "@/lib/server/chat-apps/store";
import { conversationUrl } from "@/lib/server/chat-apps/intercom";

const params = z.object({ id: z.uuid() });

/** Intercom conversations linked to a ticket (anyone who can see the ticket). */
export const GET = route({ params }, async ({ db, params: p }) => {
  const rows = must(await db.from("intercom_links").select("id,conversation_id,title,created_at").eq("work_item_id", p.id).order("created_at")) ?? [];
  if (!rows.length) return { links: [] };
  const app = await loadApp("intercom");
  return { links: rows.map((r) => ({ ...r, url: conversationUrl(app.config.app_id, r.conversation_id) })) };
});

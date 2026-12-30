import { after } from "next/server";
import { route } from "@/lib/api/route";
import { ApiError, unauthorized } from "@/lib/api/errors";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { createServiceClient } from "@/lib/server/supabase";
import { loadApp, touchApp, type ChatApp } from "@/lib/server/chat-apps/store";
import { ChatError, asPerson, parseTicketRef, personByEmail, ticketUrl } from "@/lib/server/chat-apps/act-as";
import { dbAs } from "@/lib/server/mcp-auth";
import { addNote, escHtml, link, noteText, parseNoteCommand, verifyIntercom } from "@/lib/server/chat-apps/intercom";

type IntercomPart = { part_type?: string; body?: string; author?: { type?: string; email?: string } };
type IntercomConversation = {
  id?: string | number;
  title?: string | null;
  source?: { body?: string };
  conversation_parts?: { conversation_parts?: IntercomPart[] };
};
type IntercomNotification = { topic?: string; data?: { item?: IntercomConversation } };

const MAX_BODY = 2_000_000;

/**
 * Intercom webhook. Teammates write a note in a conversation:
 *   "workloop new [KEY] [title]"  creates a ticket and links the conversation,
 *   "workloop link WL-12"         links the conversation to an existing ticket.
 * Workloop answers with a note, and later notes each status change of the ticket.
 */
export const POST = route({ auth: "public" }, async ({ req, db, ip }) => {
  await checkRateLimit(db, "webhook", `ip:${ip}`);
  if (Number(req.headers.get("content-length") ?? "0") > MAX_BODY) throw new ApiError("payload_too_large", "Payload is too large");
  const raw = await req.text();
  const app = await loadApp("intercom");
  if (!verifyIntercom(app.secrets.client_secret, raw, req.headers.get("x-hub-signature"))) {
    throw unauthorized("Intercom signature doesn't match. Check the client secret in Workloop's Intercom settings.");
  }
  let n: IntercomNotification;
  try {
    n = JSON.parse(raw);
  } catch {
    throw new ApiError("bad_request", "Invalid JSON");
  }
  void touchApp("intercom");
  if (!app.enabled || n?.topic !== "conversation.admin.noted") return Response.json({ ok: true });
  const conv = n.data?.item;
  const parts: IntercomPart[] = conv?.conversation_parts?.conversation_parts ?? [];
  const note = [...parts].reverse().find((p) => p.part_type === "note");
  const cmd = parseNoteCommand(noteText(note?.body));
  if (!cmd || !conv?.id) return Response.json({ ok: true });
  // Intercom waits only 5 seconds, so the work runs after the answer.
  after(() => handle(app, String(conv.id), conv, note, cmd).catch((e) => console.error("[intercom]", e instanceof ChatError ? e.message : e)));
  return Response.json({ ok: true });
});

async function handle(app: ChatApp<"intercom">, conversationId: string, conv: IntercomConversation, note: IntercomPart | undefined, cmd: NonNullable<ReturnType<typeof parseNoteCommand>>) {
  const say = (html: string) => addNote(app.secrets.access_token, app.config.region, app.config.admin_id, conversationId, html);
  try {
    if (note?.author?.type !== "admin") throw new ChatError("Only teammates can use Workloop commands.");
    const person = await personByEmail(note.author.email);
    const svc = createServiceClient();
    if (cmd.kind === "new") {
      const project = cmd.project ?? app.config.default_project;
      if (!project) throw new ChatError("Start with a project key, like: workloop new WL Fix the login page. (No default project is set.)");
      const first = noteText(conv.source?.body ?? "");
      const title = cmd.title || conv.title || first.split("\n")[0] || `Intercom conversation ${conversationId}`;
      const description = [first ? `Customer wrote:\n${first.slice(0, 4000)}` : null, `From Intercom conversation ${conversationId}`].filter(Boolean).join("\n\n");
      const t = await (await asPerson(person, "intercom")).createTicket(project, title, description);
      await svc.from("intercom_links").upsert({ work_item_id: t.id, conversation_id: conversationId, title: (conv.title ?? title).slice(0, 300), created_by: person.user_id }, { onConflict: "work_item_id,conversation_id" });
      await say(`<p>Created Workloop ticket ${link(t.url, `${t.key} ${t.title}`)}. Status changes will be noted here.</p>`);
      return;
    }
    const ref = parseTicketRef(cmd.ref);
    if (!ref) throw new ChatError("Write it like: workloop link WL-12");
    // Check that this teammate can see the ticket, as themselves.
    const userDb = await dbAs(person.user_id);
    const { data: p } = await userDb.from("projects").select("id").eq("key", ref.key).maybeSingle();
    const { data: w } = p ? await userDb.from("work_items").select("id,title").eq("project_id", p.id).eq("number", ref.number).is("deleted_at", null).maybeSingle() : { data: null };
    if (!w) throw new ChatError(`${ref.key}-${ref.number} doesn't exist, or you can't see it in Workloop.`);
    await svc.from("intercom_links").upsert({ work_item_id: w.id, conversation_id: conversationId, title: (conv.title ?? null)?.slice(0, 300) ?? null, created_by: person.user_id }, { onConflict: "work_item_id,conversation_id" });
    await say(`<p>Linked to Workloop ticket ${link(await ticketUrl(ref.key, ref.number), `${ref.key}-${ref.number} ${w.title}`)}. Status changes will be noted here.</p>`);
  } catch (e) {
    await say(`<p>Workloop couldn't do that: ${escHtml(e instanceof ChatError ? e.message : "something went wrong. Try again in a moment.")}</p>`).catch(() => {});
    if (!(e instanceof ChatError)) throw e;
  }
}

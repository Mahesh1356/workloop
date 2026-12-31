import { z } from "zod";
import { after } from "next/server";
import { route, must } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { tiptapDoc } from "@/lib/shared/schemas";
import { docState, idParam, saveMerged } from "../../_lib/docs";
import { contentState, fromB64 } from "../../_lib/yjs";
import { broadcastDocUpdate } from "../../_lib/broadcast";
import * as Y from "yjs";

const body = z.object({
  /** The whole page as Tiptap JSON (what GET /docs/{id} answers in doc.content). */
  content: tiptapDoc.describe(
    'The whole page as Tiptap JSON: {"type":"doc","content":[blocks]}. Blocks: paragraph, heading (attrs.level 1-3), bulletList and orderedList (of listItem), taskList (of taskItem, attrs.checked), codeBlock (attrs.language), blockquote, horizontalRule, table (of tableRow, of tableHeader or tableCell, each holding paragraphs). Text is {"type":"text","text":"..."} with optional marks: bold, italic, strike, underline, code, link (attrs.href). Example: {"type":"paragraph","content":[{"type":"text","text":"Status: "},{"type":"text","text":"done","marks":[{"type":"bold"}]}]}.',
  ),
  /** The page version the client started editing from (doc.version). */
  version: z.number().int().min(0),
  title: z.string().trim().min(1).max(300).optional(),
});

/**
 * Save a page's content as Tiptap JSON, from a client without Yjs: the phone app, or an AI app
 * that wants formatting the docs tools' plain text can't carry (bold, code, links, tables).
 * Read the page first (GET /docs/{id}) for doc.version and doc.content. The server
 * turns the text into a live-editing edit and merges it, so people with the
 * page open see it within a second or so, history, @mentions and snapshots
 * work as usual, and nobody's text is overwritten. If the page changed since
 * `version`, the answer is 409 version_conflict with the current page in
 * details, so the app can show it and let the person try again.
 */
export const POST = route({ params: idParam, body, maxBody: 4_400_000 }, async ({ db, params, body }) => {
  const st = await docState(db, params.id, "edit");
  if (st.deleted) throw new ApiError("bad_request", "This page is in the trash. Restore it to edit.");
  if (body.version !== st.version) {
    const cur = must(await db.from("docs").select("id,title,content,version,updated_at").eq("id", params.id).single());
    throw new ApiError("version_conflict", "Someone changed this page while you were editing. Check their changes and save again.", { current: cur });
  }
  const stored = st.state ? fromB64(st.state) : null;
  let next: { state: Uint8Array; update: Uint8Array };
  try {
    next = contentState(stored, body.content, body.title ?? null);
  } catch {
    throw new ApiError("bad_request", "This content doesn't fit the page editor (unknown block or mark)");
  }
  const res = await saveMerged(db, params.id, {
    update: next.update,
    // Our own state vector: if an edit lands between our read and the save, the
    // server merges both and stores the merged text instead of ours.
    stateVector: Y.encodeStateVectorFromUpdate(next.state),
    content: body.content,
    title: body.title ?? null,
  });
  try {
    after(() => broadcastDocUpdate(params.id, next.update));
  } catch {
    /* outside a request scope (tests) */
  }
  return { version: res.version, updated_at: res.updated_at, merged_from_server: res.merged_from_server, content: res.content ?? body.content };
});

import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { ApiError, badRequest, fromDbError } from "@/lib/api/errors";
import { tiptapDoc, uuid } from "@/lib/shared/schemas";
import { TIPTAP_GUIDE } from "@/lib/shared/tiptap-guide";
import { assertDocSize, toPlainText } from "@/lib/shared/tiptap";
import type { Json } from "@/lib/db/types";
import { idParam, notifyNewMentions } from "../../_lib/items";

const COMMENT_COLS = "id,body,author_id,author_label,author_detail,parent_id,reply_to_id,edited_at,version,created_at,author:profiles!comments_author_id_fkey(user_id,display_name,avatar_path,email)";

/**
 * Comment on a ticket, or reply to one of its comments with parent_id. Viewers may
 * comment too (RLS: anyone who can see the ticket). Replies are one level deep: a
 * reply to a reply joins the same thread (parent_id is the thread's top comment) and
 * reply_to_id keeps the comment that was answered.
 */
export const POST = route({ usage: "comment_added", params: idParam, body: z.object({ body: tiptapDoc.describe(`The comment as ${TIPTAP_GUIDE}`), parent_id: uuid.optional() }) }, async ({ db, params, body, user }) => {
  try {
    assertDocSize(body.body, 200_000);
  } catch {
    throw new ApiError("payload_too_large", "The comment is too long");
  }
  const text = toPlainText(body.body);
  if (!text.trim() && !JSON.stringify(body.body).includes('"image"')) throw new ApiError("bad_request", "Write something first");
  if (body.parent_id) {
    const parent = await db.from("comments").select("id,work_item_id,deleted_at").eq("id", body.parent_id).maybeSingle();
    if (parent.error) throw fromDbError(parent.error);
    if (!parent.data || parent.data.work_item_id !== params.id) throw badRequest("The comment you're replying to isn't on this ticket", { field: "parent_id" });
    if (parent.data.deleted_at) throw badRequest("The comment you're replying to was deleted", { field: "parent_id" });
  }
  const comment = must(
    await db
      .from("comments")
      .insert({ work_item_id: params.id, author_id: user.id, body: body.body as NonNullable<Json>, body_text: text, parent_id: body.parent_id ?? null })
      .select(COMMENT_COLS)
      .single(),
  );
  await notifyNewMentions(db, params.id, body.body, undefined, user.id);
  return Response.json({ comment }, { status: 201 });
});

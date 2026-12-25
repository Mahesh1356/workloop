import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, fromDbError, notFound } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import { tiptapDoc, uuid } from "@/lib/shared/schemas";
import { assertDocSize, toPlainText } from "@/lib/shared/tiptap";
import type { Json } from "@/lib/db/types";
import { notifyNewMentions } from "../../items/_lib/items";

const params = z.object({ id: uuid });
const COLS = "id,body,author_id,parent_id,reply_to_id,edited_at,version,created_at,work_item_id";

/** Edit my own comment (versioned). Mentions added in the edit notify those people. */
export const PATCH = route({ params, body: z.object({ body: tiptapDoc, version: z.number().int().min(1) }) }, async ({ db, params, body, user }) => {
  const cur = await db.from("comments").select("id,author_id,body,work_item_id,deleted_at").eq("id", params.id).maybeSingle();
  if (cur.error) throw fromDbError(cur.error);
  if (!cur.data || cur.data.deleted_at) throw notFound("Comment not found");
  if (cur.data.author_id !== user.id) throw new ApiError("forbidden", "You can only edit your own comments");
  try {
    assertDocSize(body.body, 200_000);
  } catch {
    throw new ApiError("payload_too_large", "The comment is too long");
  }
  const comment = await updateVersioned(
    db,
    "comments",
    params.id,
    body.version,
    { body: body.body as NonNullable<Json>, body_text: toPlainText(body.body), edited_at: new Date().toISOString() },
    COLS,
  );
  await notifyNewMentions(db, cur.data.work_item_id, body.body, cur.data.body, user.id);
  return { comment };
});

/** Delete (soft) a comment: its author, or a project admin removing it. */
export const DELETE = route({ params }, async ({ db, params }) => {
  const r = await db.from("comments").update({ deleted_at: new Date().toISOString() }).eq("id", params.id).is("deleted_at", null).select("id");
  if (r.error) throw fromDbError(r.error);
  if (!r.data.length) {
    const seen = await db.from("comments").select("id,deleted_at").eq("id", params.id).maybeSingle();
    if (seen.error) throw fromDbError(seen.error);
    if (!seen.data) throw notFound("Comment not found");
    if (!seen.data.deleted_at) throw new ApiError("forbidden", "You can only delete your own comments");
  }
  return { ok: true };
});

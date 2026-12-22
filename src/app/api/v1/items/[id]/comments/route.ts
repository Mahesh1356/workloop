import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { tiptapDoc } from "@/lib/shared/schemas";
import { assertDocSize, toPlainText } from "@/lib/shared/tiptap";
import type { Json } from "@/lib/db/types";
import { idParam, notifyNewMentions } from "../../_lib/items";

const COMMENT_COLS = "id,body,author_id,edited_at,version,created_at,author:profiles!comments_author_id_fkey(user_id,display_name,avatar_path,email)";

/** Comment on a ticket. Viewers may comment too (RLS: anyone who can see the ticket). */
export const POST = route({ params: idParam, body: z.object({ body: tiptapDoc }) }, async ({ db, params, body, user }) => {
  try {
    assertDocSize(body.body, 200_000);
  } catch {
    throw new ApiError("payload_too_large", "The comment is too long");
  }
  const text = toPlainText(body.body);
  if (!text.trim() && !JSON.stringify(body.body).includes('"image"')) throw new ApiError("bad_request", "Write something first");
  const comment = must(
    await db
      .from("comments")
      .insert({ work_item_id: params.id, author_id: user.id, body: body.body as NonNullable<Json>, body_text: text })
      .select(COMMENT_COLS)
      .single(),
  );
  await notifyNewMentions(db, params.id, body.body, undefined, user.id);
  return Response.json({ comment }, { status: 201 });
});

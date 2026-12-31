import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { mediaError } from "../../../uploads/_lib/files";

const params = z.object({ id: z.uuid() });
const body = z
  .object({ workItemId: z.uuid().optional(), docId: z.uuid().optional() })
  .refine((b) => !!b.workItemId !== !!b.docId, { message: "Give workItemId or docId" });

/** Reuse a stored file on another ticket or doc (no copy is made). */
export const POST = route({ usage: "media_linked", params, body }, async ({ db, user, params: p, body: b }) => {
  const r = await db
    .from("attachment_links")
    .insert({ attachment_id: p.id, work_item_id: b.workItemId ?? null, doc_id: b.docId ?? null, created_by: user.id })
    .select("id,attachment_id,work_item_id,doc_id,created_at")
    .single();
  if (r.error) {
    if (r.error.code === "23505") throw new ApiError("conflict", "This file is already linked there");
    if (r.error.code === "42501") throw new ApiError("forbidden", "You can't link this file there (it may already belong to it, or you can't edit it)");
    throw mediaError(r.error);
  }
  return Response.json({ link: r.data }, { status: 201 });
});

import { z } from "zod";
import { route } from "@/lib/api/route";
import { mediaError } from "../uploads/_lib/files";

const query = z
  .object({ workItemId: z.uuid().optional(), docId: z.uuid().optional() })
  .refine((q) => !!q.workItemId !== !!q.docId, { message: "Give workItemId or docId" });

const COLS = "id,file_name,size,mime,width,height,thumb_path,note,deleted_at,uploaded_by,created_at";

/**
 * Files of one ticket or doc: its own uploads (removed ones stay as tombstones)
 * plus files linked from the media library. Two small indexed queries, RLS applied.
 */
export const GET = route({ query }, async ({ db, query: q }) => {
  const col = q.workItemId ? "work_item_id" : "doc_id";
  const id = (q.workItemId ?? q.docId)!;
  const [own, links] = await Promise.all([
    db.from("attachments").select(COLS).eq(col, id).eq("status", "ready").order("created_at").limit(300),
    db
      .from("attachment_links")
      .select(`id,created_at,created_by,attachment:attachments(${COLS})`)
      .eq(col, id)
      .order("created_at")
      .limit(300),
  ]);
  if (own.error) throw mediaError(own.error);
  if (links.error) throw mediaError(links.error);
  const linked = (links.data ?? [])
    .filter((l) => l.attachment)
    .map((l) => ({ ...(l.attachment as unknown as Record<string, unknown>), link_id: l.id, linked_at: l.created_at, linked_by: l.created_by }));
  return { files: own.data ?? [], linked };
});

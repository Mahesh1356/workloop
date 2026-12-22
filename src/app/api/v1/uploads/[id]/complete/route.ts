import { z } from "zod";
import { route } from "@/lib/api/route";
import { notFound } from "@/lib/api/errors";
import { storageContentType } from "@/lib/shared/file-rules";
import { mediaError, removeObjects, toUploaded, type AttachmentRow } from "../../_lib/files";

const params = z.object({ id: z.uuid() });

/** Finish an upload: Postgres checks the stored object's size and type, then marks the file ready. */
export const POST = route({ params }, async ({ db, user, params: p }) => {
  const row = await db.from("attachments").select("id,file_path,thumb_path,mime,uploaded_by").eq("id", p.id).maybeSingle();
  if (row.error || !row.data || row.data.uploaded_by !== user.id) throw notFound("Upload not found");
  const r = await db.rpc("attachment_complete", { p_id: p.id, p_content_type: storageContentType(row.data.mime) });
  if (r.error) {
    if (r.error.code === "WL409") {
      // The object doesn't match what was announced (size or type): throw it away.
      await removeObjects(db, [row.data.file_path, row.data.thumb_path]);
      await db.rpc("attachments_discard", { p_ids: [p.id] });
    }
    throw mediaError(r.error);
  }
  return { file: toUploaded(r.data as unknown as AttachmentRow) };
});

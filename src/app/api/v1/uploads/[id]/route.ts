import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, badRequest, notFound } from "@/lib/api/errors";
import { MAX_API_BODY, storageContentType } from "@/lib/shared/file-rules";
import { BUCKET, removeObjects } from "../_lib/files";

const params = z.object({ id: z.uuid() });
const query = z.object({ part: z.enum(["file", "thumb"]).default("file") });

/** Small uploads: the browser PUTs the bytes here and we store them as the signed-in person. */
export const PUT = route({ params, query }, async ({ db, user, params: p, query: q, req }) => {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > MAX_API_BODY) throw new ApiError("payload_too_large", "Files over 4 MB must use the upload link");
  const row = await db
    .from("attachments")
    .select("id,file_path,thumb_path,size,mime,status,uploaded_by")
    .eq("id", p.id)
    .maybeSingle();
  if (row.error || !row.data || row.data.uploaded_by !== user.id) throw notFound("Upload not found");
  const a = row.data;
  if (a.status !== "pending") throw new ApiError("conflict", "This upload is already finished");
  const path = q.part === "thumb" ? a.thumb_path : a.file_path;
  if (!path) throw badRequest("This upload has no thumbnail");

  const bytes = await req.arrayBuffer();
  if (bytes.byteLength > MAX_API_BODY) throw new ApiError("payload_too_large", "Files over 4 MB must use the upload link");
  if (q.part === "file" && bytes.byteLength !== Number(a.size)) throw badRequest("The file size doesn't match what was announced");
  if (q.part === "thumb" && bytes.byteLength > 1024 * 1024) throw new ApiError("payload_too_large", "Thumbnail is too large");

  const contentType = q.part === "thumb" ? "image/webp" : storageContentType(a.mime);
  const up = await db.storage.from(BUCKET).upload(path, bytes, { contentType, upsert: true, cacheControl: "31536000" });
  if (up.error) {
    const status = (up.error as { statusCode?: string | number }).statusCode;
    if (String(status) === "403") throw new ApiError("forbidden", "You can't add files here");
    throw new ApiError("internal", `Storage refused the file: ${up.error.message}`);
  }
  return { ok: true };
});

/** Cancel an unfinished upload (the browser calls this on abort or error). */
export const DELETE = route({ params }, async ({ db, user, params: p }) => {
  const row = await db.from("attachments").select("id,file_path,thumb_path,status,uploaded_by").eq("id", p.id).maybeSingle();
  if (row.error || !row.data || row.data.uploaded_by !== user.id) throw notFound("Upload not found");
  if (row.data.status !== "pending") throw new ApiError("conflict", "This upload is already finished");
  await removeObjects(db, [row.data.file_path, row.data.thumb_path]);
  await db.rpc("attachments_discard", { p_ids: [p.id] });
  return { ok: true };
});

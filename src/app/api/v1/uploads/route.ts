import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, badRequest } from "@/lib/api/errors";
import { checkUpload, DIRECT_UPLOAD_OVER, safeFileName, storageContentType } from "@/lib/shared/file-rules";
import { BUCKET, cleanupStale, mediaError } from "./_lib/files";

const body = z
  .object({
    fileName: z.string().trim().min(1).max(200),
    size: z.number().int().positive(),
    mime: z.string().trim().max(150).default("application/octet-stream"),
    workItemId: z.uuid().optional(),
    docId: z.uuid().optional(),
    kind: z.enum(["file", "image"]).default("file"),
    width: z.number().int().positive().max(50_000).optional(),
    height: z.number().int().positive().max(50_000).optional(),
    hasThumb: z.boolean().optional(),
  })
  .refine((b) => !!b.workItemId !== !!b.docId, { message: "Give workItemId or docId" });

/**
 * Start an upload. Creates a pending attachment row as the signed-in person
 * (row level security checks edit rights on the ticket or doc), then either
 * asks for the bytes through our API (small files) or returns a one-time
 * Storage upload link for one exact path (files over 4 MB).
 */
export const POST = route({ usage: "file_uploaded", body, limit: "upload" }, async ({ db, user, body: b }) => {
  const mime = (b.mime || "application/octet-stream").toLowerCase();
  const problem = checkUpload({ fileName: b.fileName, size: b.size, mime, kind: b.kind });
  if (problem) throw b.size > 0 && /5 MB|50 MB/.test(problem) ? new ApiError("payload_too_large", problem) : badRequest(problem);

  await cleanupStale(db, user.id);

  const id = crypto.randomUUID();
  const path = `att/${id}/${safeFileName(b.fileName)}`;
  const thumbPath = b.kind === "image" && b.hasThumb ? `att/${id}/thumb.webp` : null;
  const ins = await db.from("attachments").insert({
    id,
    work_item_id: b.workItemId ?? null,
    doc_id: b.docId ?? null,
    file_path: path,
    thumb_path: thumbPath,
    file_name: b.fileName,
    size: b.size,
    mime,
    width: b.width ?? null,
    height: b.height ?? null,
    uploaded_by: user.id,
    status: "pending",
  });
  if (ins.error) {
    if (ins.error.code === "42501" || ins.error.code === "23503") throw new ApiError("forbidden", "You can't add files here");
    throw mediaError(ins.error);
  }

  const contentType = storageContentType(mime);
  if (b.size <= DIRECT_UPLOAD_OVER) return { id, mode: "api", contentType, thumbPath };

  // Created with the person's own client: Storage checks the insert policy for this exact path.
  const signed = await db.storage.from(BUCKET).createSignedUploadUrl(path);
  if (signed.error || !signed.data) {
    await db.rpc("attachments_discard", { p_ids: [id] });
    throw new ApiError("forbidden", "Couldn't prepare the upload link");
  }
  return { id, mode: "direct", uploadUrl: signed.data.signedUrl, token: signed.data.token, path, thumbPath, contentType };
});

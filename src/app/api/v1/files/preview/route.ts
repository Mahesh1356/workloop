import { z } from "zod";
import { ApiError, badRequest, notFound } from "@/lib/api/errors";
import { route } from "@/lib/api/route";
import { MAX_PREVIEW_BYTES, previewAttachmentId, previewKind, previewLink } from "@/lib/shared/file-preview";
import { fetchLinkedFile } from "@/lib/server/linked-file";
import { BUCKET, mediaError } from "../../uploads/_lib/files";

const body = z.object({ href: z.string().min(1).max(4096) });

/** Read the bounded bytes of an accessible attachment or a public linked file for preview. */
export const POST = route({ body, maxBody: 8192, limit: "file_preview" }, async ({ db, req, body }) => {
  const link = previewLink(body.href, req.nextUrl.origin, "");
  if (!link?.supported) throw badRequest("This file type or provider doesn’t offer a preview here.");
  let file: { bytes: Uint8Array; mime: string; name: string };
  if (link.local) {
    const id = previewAttachmentId(link.href)!;
    const { data, error } = await db.from("attachments").select("file_path,file_name,mime,size")
      .eq("id", id).eq("status", "ready").is("deleted_at", null).maybeSingle();
    if (error) throw mediaError(error);
    if (!data) throw notFound("This attachment was removed or you don’t have access to it.");
    if (!previewKind(data.file_name, data.mime)) throw badRequest("This attachment type doesn’t offer a preview here.");
    if (Number(data.size) > MAX_PREVIEW_BYTES) throw new ApiError("payload_too_large", "This file is too large to preview.");
    const stored = await db.storage.from(BUCKET).download(data.file_path);
    if (stored.error || !stored.data) throw notFound("This attachment is unavailable.");
    if (stored.data.size > MAX_PREVIEW_BYTES) throw new ApiError("payload_too_large", "This file is too large to preview.");
    file = { bytes: new Uint8Array(await stored.data.arrayBuffer()), mime: data.mime, name: data.file_name };
  } else {
    file = await fetchLinkedFile(new URL(link.href), AbortSignal.any([req.signal, AbortSignal.timeout(6500)]));
  }
  const kind = previewKind(file.name, file.mime);
  if (!kind) throw badRequest("The link didn’t return a supported file, or the provider requires sign-in.");
  return new Response(Uint8Array.from(file.bytes).buffer, {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": "attachment",
      "x-content-type-options": "nosniff",
      "x-workloop-preview": kind,
      "x-workloop-file-type": file.mime.split(";")[0]?.trim().toLowerCase() || "application/octet-stream",
    },
  });
});

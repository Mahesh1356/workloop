import "server-only";
import { ApiError, fromDbError, notFound } from "@/lib/api/errors";
import type { Db } from "@/lib/server/supabase";
import { MAX_MARKDOWN_PREVIEW_BYTES } from "@/lib/shared/markdown-file";

export const BUCKET = "workloop";
/** Signed view links last 1 hour; browsers may reuse our redirect a little less than that. */
export const VIEW_TTL = 3600;
export const REDIRECT_MAX_AGE = 3000;

export async function readMarkdownFile(db: Db, path: string, size: number) {
  const tooLarge = () => new ApiError("payload_too_large", "This file is too large to preview. Download it to read the original.");
  if (size > MAX_MARKDOWN_PREVIEW_BYTES) throw tooLarge();
  const { data, error } = await db.storage.from(BUCKET).download(path);
  if (error || !data) throw notFound("Markdown file not found");
  if (data.size > MAX_MARKDOWN_PREVIEW_BYTES) throw tooLarge();
  return { markdown: await data.text() };
}

/** Map errors from the media SQL functions (custom SQLSTATEs) to API errors. */
export function mediaError(e: { code?: string; message?: string; details?: string | null }): ApiError {
  switch (e.code) {
    case "WL404":
      return new ApiError("not_found", e.message ?? "Not found");
    case "WL409":
      return new ApiError("conflict", e.message ?? "Conflict");
    case "WL400":
      return new ApiError("bad_request", e.message ?? "Invalid request");
    case "42501":
      return new ApiError("forbidden", e.message && !/policy|permission denied/i.test(e.message) ? e.message : "You don't have access to this");
    default:
      return fromDbError(e);
  }
}

export function must<T>(r: { data: T | null; error: { code?: string; message?: string } | null }, msg = "Not found"): T {
  if (r.error) throw mediaError(r.error);
  if (r.data === null || r.data === undefined) throw notFound(msg);
  return r.data;
}

export type AttachmentRow = {
  id: string;
  file_name: string;
  size: number;
  mime: string;
  width: number | null;
  height: number | null;
  thumb_path: string | null;
};

export const fileUrl = (id: string, thumb = false) => `/api/v1/files/${id}${thumb ? "?thumb=1" : ""}`;

/** The shape uploadFile() resolves with. */
export function toUploaded(a: AttachmentRow) {
  return {
    id: a.id,
    url: fileUrl(a.id),
    thumbUrl: a.thumb_path ? fileUrl(a.id, true) : undefined,
    fileName: a.file_name,
    mime: a.mime,
    size: Number(a.size),
    width: a.width ?? undefined,
    height: a.height ?? undefined,
  };
}

/** Remove objects as the signed-in person (Storage policies apply). Errors are logged, not thrown. */
export async function removeObjects(db: Db, paths: (string | null | undefined)[]): Promise<boolean> {
  const list = paths.filter((p): p is string => !!p);
  if (!list.length) return true;
  const { error } = await db.storage.from(BUCKET).remove(list);
  if (error) {
    console.error("[workloop] storage remove failed", error.message);
    return false;
  }
  return true;
}

export async function cancelPendingUpload(db: Db, userId: string, id: string) {
  const row = await db.from("attachments").select("file_path,thumb_path,status,uploaded_by").eq("id", id).maybeSingle();
  if (row.error || !row.data || row.data.uploaded_by !== userId) throw notFound("Upload not found");
  if (row.data.status !== "pending") throw new ApiError("conflict", "This upload is already finished");
  await removeObjects(db, [row.data.file_path, row.data.thumb_path]);
  await db.rpc("attachments_discard", { p_ids: [id] });
}

/** Lazily drop the caller's uploads that never finished (older than a day). One indexed query when there are none. */
export async function cleanupStale(db: Db, userId: string) {
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data } = await db
    .from("attachments")
    .select("id,file_path,thumb_path")
    .eq("uploaded_by", userId)
    .eq("status", "pending")
    .lt("created_at", since)
    .limit(20);
  if (!data?.length) return;
  await removeObjects(db, data.flatMap((a) => [a.file_path, a.thumb_path]));
  await db.rpc("attachments_discard", { p_ids: data.map((a) => a.id) });
}

"use client";

import { api, ApiClientError } from "@/lib/client/api";
import { compressImage, isCompressible } from "@/lib/client/image-compress";
import { checkUpload } from "@/lib/shared/file-rules";

export type UploadTarget = { workItemId?: string; docId?: string };
export type UploadedFile = { id: string; url: string; thumbUrl?: string; fileName: string; mime: string; size: number; width?: number; height?: number };
export type UploadOptions = UploadTarget & { onProgress?: (pct: number) => void; signal?: AbortSignal };

/** A friendly, user-facing upload problem (show `message` in a toast). */
export class UploadError extends Error {
  code: string;
  constructor(message: string, code = "upload_failed") {
    super(message);
    this.name = "UploadError";
    this.code = code;
  }
}

type StartRes =
  | { id: string; mode: "api"; contentType: string; thumbPath: string | null }
  | { id: string; mode: "direct"; uploadUrl: string; token: string; path: string; thumbPath: string | null; contentType: string };

/** PUT with upload progress (fetch has no upload progress events). */
function putWithProgress(url: string, body: Blob, contentType: string, onProgress?: (loaded: number) => void, signal?: AbortSignal, extra?: Record<string, string>) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.withCredentials = url.startsWith("/");
    xhr.setRequestHeader("Content-Type", contentType);
    for (const [k, v] of Object.entries(extra ?? {})) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let msg = "Upload failed";
      try {
        const j = JSON.parse(xhr.responseText);
        msg = j?.error?.message ?? j?.message ?? msg;
      } catch {
        /* not JSON */
      }
      reject(new UploadError(msg, xhr.status === 413 ? "too_large" : "upload_failed"));
    };
    xhr.onerror = () => reject(new UploadError("Network error while uploading. Check your connection and try again.", "offline"));
    xhr.onabort = () => reject(new DOMException("Upload cancelled", "AbortError"));
    if (signal) {
      if (signal.aborted) return xhr.abort();
      signal.addEventListener("abort", () => xhr.abort(), { once: true });
    }
    xhr.send(body);
  });
}

/**
 * Upload one file to a ticket or doc.
 * Images are compressed in the browser (WebP, max 2,560 px wide, plus a 400 px
 * thumbnail). Files up to 4 MB go through our API; bigger ones go straight to
 * Storage with a one-time link our API makes after checking access, type and size.
 */
export async function uploadFile(file: File, opts: UploadOptions): Promise<UploadedFile> {
  const { workItemId, docId, onProgress, signal } = opts;
  if (!workItemId === !docId) throw new UploadError("Choose a ticket or a doc to attach the file to.");

  let body: File = file;
  let thumb: Blob | null = null;
  let width: number | undefined;
  let height: number | undefined;
  const isImage = isCompressible(file);

  // Early, friendly checks (the API checks again).
  const early = checkUpload({ fileName: file.name, size: file.size || 1, mime: file.type, kind: "file" });
  if (early) throw new UploadError(early, "blocked");

  onProgress?.(0);
  if (isImage) {
    try {
      const c = await compressImage(file);
      body = c.file;
      thumb = c.thumb;
      width = c.width;
      height = c.height;
    } catch {
      // Couldn't decode (e.g. an unusual format): upload it as a plain file.
    }
  }
  if (signal?.aborted) throw new DOMException("Upload cancelled", "AbortError");

  const kind = isImage && body.type.startsWith("image/") ? "image" : "file";
  const problem = checkUpload({ fileName: body.name, size: body.size, mime: body.type, kind });
  if (problem) throw new UploadError(problem, "blocked");

  let start: StartRes;
  try {
    start = await api<StartRes>("/uploads", {
      method: "POST",
      body: { fileName: body.name, size: body.size, mime: body.type || "application/octet-stream", kind, width, height, hasThumb: !!thumb, workItemId, docId },
      signal,
    });
  } catch (e) {
    if (e instanceof ApiClientError) throw new UploadError(e.message, e.code);
    throw e;
  }

  const total = body.size + (thumb?.size ?? 0);
  let thumbDone = 0;
  const report = (mainLoaded: number) => onProgress?.(Math.min(99, Math.round(((mainLoaded + thumbDone) / total) * 100)));

  try {
    if (thumb) {
      await putWithProgress(`/api/v1/uploads/${start.id}?part=thumb`, thumb, "image/webp", undefined, signal);
      thumbDone = thumb.size;
      report(0);
    }
    if (start.mode === "direct") {
      await putWithProgress(start.uploadUrl, body, start.contentType, report, signal, { "x-upsert": "true", "cache-control": "max-age=31536000" });
    } else {
      await putWithProgress(`/api/v1/uploads/${start.id}`, body, "application/octet-stream", report, signal);
    }
    const done = await api<{ file: UploadedFile }>(`/uploads/${start.id}/complete`, { method: "POST", body: {} });
    onProgress?.(100);
    return done.file;
  } catch (e) {
    // Best effort: drop the unfinished upload so it doesn't linger.
    void fetch(`/api/v1/uploads/${start.id}`, { method: "DELETE", credentials: "same-origin" }).catch(() => undefined);
    if (e instanceof ApiClientError) throw new UploadError(e.message, e.code);
    throw e;
  }
}

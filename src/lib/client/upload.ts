"use client";
// Placeholder with the final signature; the files feature replaces the body.
export type UploadTarget = { workItemId?: string; docId?: string };
export type UploadedFile = { id: string; url: string; thumbUrl?: string; fileName: string; mime: string; size: number; width?: number; height?: number };
export type UploadOptions = UploadTarget & { onProgress?: (pct: number) => void; signal?: AbortSignal };

/** Compress images in the browser, then upload through the API (or a one-time link for 4-5 MB+). */
export async function uploadFile(file: File, opts: UploadOptions): Promise<UploadedFile> {
  void file;
  void opts;
  throw new Error("Uploads are not available yet");
}

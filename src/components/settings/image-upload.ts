"use client";

import { ApiClientError } from "@/lib/client/api";

/** Shrink an image in the browser (longest side `max` px) and return a PNG/JPEG/WebP blob. */
export async function shrinkImage(file: File, max = 256): Promise<Blob> {
  if (file.type === "image/gif") return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("That file isn't an image we can read");
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, h);
  const type = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not process the image"))), type, 0.9));
}

/** PUT raw image bytes to one of our upload endpoints (logo, avatar). */
export async function putImage<T>(path: string, blob: Blob): Promise<T> {
  const res = await fetch(`/api/v1${path}`, { method: "PUT", headers: { "Content-Type": blob.type }, body: blob, credentials: "same-origin" });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiClientError(res.status, json?.error?.code ?? "error", json?.error?.message ?? res.statusText);
  return json as T;
}

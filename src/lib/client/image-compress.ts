"use client";

import { IMAGE_MAX_WIDTH, RASTER_IMAGE_MIMES, THUMB_WIDTH } from "@/lib/shared/file-rules";

export type CompressedImage = {
  /** The file to upload (WebP when the browser can encode it). */
  file: File;
  /** A small preview, 400 px wide. */
  thumb: Blob | null;
  width: number;
  height: number;
};

/** Images we resize in the browser. GIFs keep their animation (only a still thumbnail is made). */
export function isCompressible(file: File) {
  return RASTER_IMAGE_MIMES.has(file.type);
}

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      /* fall back to <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function sizeOf(src: ImageBitmap | HTMLImageElement) {
  return "naturalWidth" in src ? { w: src.naturalWidth, h: src.naturalHeight } : { w: src.width, h: src.height };
}

async function encode(src: ImageBitmap | HTMLImageElement, width: number, height: number, quality: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't process images");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, width, height);
  const toBlob = (type: string, q: number) => new Promise<Blob | null>((res) => canvas.toBlob(res, type, q));
  let blob = await toBlob("image/webp", quality);
  // Safari can't encode WebP and silently returns PNG: use JPEG there.
  if (!blob || blob.type !== "image/webp") blob = await toBlob("image/jpeg", quality);
  if (!blob) throw new Error("Couldn't compress this image");
  canvas.width = canvas.height = 0;
  return blob;
}

function renamed(name: string, type: string) {
  const ext = type === "image/webp" ? "webp" : type === "image/jpeg" ? "jpg" : type.split("/")[1] || "img";
  const base = name.replace(/\.[^./\\]+$/, "") || "image";
  return `${base}.${ext}`;
}

/**
 * Resize to at most 2,560 px wide and re-encode as WebP (JPEG on Safari),
 * plus a 400 px thumbnail. Keeps the original when it is already smaller and
 * needs no resize. GIFs are uploaded as they are (animation kept).
 */
export async function compressImage(file: File): Promise<CompressedImage> {
  const src = await decode(file);
  try {
    const { w, h } = sizeOf(src);
    if (!w || !h) throw new Error("Couldn't read this image");
    const tw = Math.min(THUMB_WIDTH, w);
    const thumb = await encode(src, tw, Math.max(1, Math.round((h * tw) / w)), 0.72).catch(() => null);

    if (file.type === "image/gif") return { file, thumb, width: w, height: h };

    const scale = Math.min(1, IMAGE_MAX_WIDTH / w);
    const width = Math.max(1, Math.round(w * scale));
    const height = Math.max(1, Math.round(h * scale));
    const blob = await encode(src, width, height, 0.82);
    if (scale === 1 && blob.size >= file.size && (file.type === "image/webp" || file.type === "image/jpeg")) {
      return { file, thumb, width: w, height: h };
    }
    const out = new File([blob], renamed(file.name, blob.type), { type: blob.type, lastModified: Date.now() });
    return { file: out, thumb, width, height };
  } finally {
    if ("close" in src) src.close();
  }
}

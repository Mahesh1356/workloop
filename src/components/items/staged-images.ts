"use client";

import { useCallback, useEffect, useRef } from "react";
import type { JSONContent } from "@tiptap/react";
import { uploadFile } from "@/lib/client/upload";
import { checkUpload } from "@/lib/shared/file-rules";
import { imageSources, mapImages } from "@/lib/shared/tiptap";

/**
 * Images added to a ticket that doesn't exist yet (the new-ticket form).
 * Attachments always belong to a ticket, so each image shows from a local
 * preview address until the ticket is created, then uploads to it.
 */
export function useStagedImages() {
  const files = useRef(new Map<string, File>());

  /** Keep an image for later; returns a local preview address for the editor. */
  const stage = useCallback(async (file: File) => {
    const problem = checkUpload({ fileName: file.name, size: file.size, mime: file.type, kind: "file" });
    if (problem) throw new Error(problem);
    const src = URL.createObjectURL(file);
    files.current.set(src, file);
    return { src, fileId: null };
  }, []);

  /** Forget every kept image and free its preview. */
  const clear = useCallback(() => {
    for (const src of files.current.keys()) URL.revokeObjectURL(src);
    files.current.clear();
  }, []);
  useEffect(() => clear, [clear]);

  /** True when the document still shows an image that isn't uploaded yet. */
  const pending = useCallback((doc: JSONContent | null | undefined) => !!doc && imageSources(doc).some((src) => files.current.has(src)), []);

  /**
   * Upload the kept images that are still in the document to the ticket and
   * return the document with their stored addresses. An image that fails to
   * upload is taken out and listed in `failed`.
   */
  const uploadTo = useCallback(async (doc: JSONContent, workItemId: string) => {
    const stored = new Map<string, { src: string; fileId: string } | null>();
    const failed: string[] = [];
    for (const src of new Set(imageSources(doc))) {
      const file = files.current.get(src);
      if (!file) continue;
      try {
        const up = await uploadFile(file, { workItemId });
        stored.set(src, { src: up.url, fileId: up.id });
      } catch {
        stored.set(src, null);
        failed.push(file.name || "image");
      }
    }
    const result = mapImages(doc, (a) => {
      const src = String(a.src);
      if (!stored.has(src)) return a;
      const up = stored.get(src);
      return up ? { ...a, src: up.src, fileId: up.fileId } : null;
    });
    return { doc: result, failed };
  }, []);

  return { stage, clear, pending, uploadTo };
}

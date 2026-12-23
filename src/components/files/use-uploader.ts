"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { uploadFile, UploadError, type UploadedFile, type UploadTarget } from "@/lib/client/upload";
import { mediaKeys } from "@/components/media/hooks";

export type UploadJob = { key: string; name: string; size: number; pct: number; previewUrl?: string; error?: string };

/** Upload queue for one ticket or doc: progress rows, cancel, toasts, and a list refresh when done. */
export function useUploader(target: UploadTarget, onUploaded?: (f: UploadedFile) => void) {
  const qc = useQueryClient();
  const [jobs, setJobs] = useState<UploadJob[]>([]);
  const controllers = useRef(new Map<string, AbortController>());
  const previews = useRef(new Set<string>());

  useEffect(() => {
    const ctrls = controllers.current;
    const urls = previews.current;
    return () => {
      for (const c of ctrls.values()) c.abort();
      for (const u of urls) URL.revokeObjectURL(u);
    };
  }, []);

  const set = (key: string, patch: Partial<UploadJob>) => setJobs((js) => js.map((j) => (j.key === key ? { ...j, ...patch } : j)));
  const drop = (key: string) => setJobs((js) => js.filter((j) => j.key !== key));

  const upload = useCallback(
    async (files: File[] | FileList) => {
      const list = Array.from(files);
      if (!list.length) return;
      let uploaded = 0;
      await Promise.all(
        list.map(async (file) => {
          const key = `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`;
          const previewUrl = file.type.startsWith("image/") && file.type !== "image/svg+xml" ? URL.createObjectURL(file) : undefined;
          if (previewUrl) previews.current.add(previewUrl);
          const ctrl = new AbortController();
          controllers.current.set(key, ctrl);
          setJobs((js) => [...js, { key, name: file.name, size: file.size, pct: 0, previewUrl }]);
          try {
            const f = await uploadFile(file, { ...target, signal: ctrl.signal, onProgress: (pct) => set(key, { pct }) });
            onUploaded?.(f);
            await qc.invalidateQueries({ queryKey: mediaKeys.all });
            drop(key);
            uploaded++;
          } catch (e) {
            if ((e as Error).name === "AbortError") {
              drop(key);
            } else {
              const msg = e instanceof UploadError ? e.message : "Upload failed. Please try again.";
              set(key, { error: msg, previewUrl: undefined });
              toast.error(`${file.name}: ${msg}`);
            }
          } finally {
            controllers.current.delete(key);
            if (previewUrl) {
              URL.revokeObjectURL(previewUrl);
              previews.current.delete(previewUrl);
            }
          }
        }),
      );
      if (uploaded) toast.success(uploaded === 1 && list.length === 1 ? `Uploaded ${list[0]!.name}` : `${uploaded} ${uploaded === 1 ? "file" : "files"} uploaded`);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [target.workItemId, target.docId, onUploaded, qc],
  );

  const cancel = (key: string) => {
    const c = controllers.current.get(key);
    if (c) c.abort();
    else drop(key);
  };

  return { jobs, upload, cancel, busy: jobs.some((j) => !j.error) };
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { renderMarkdown } from "@/components/editor/markdown";

export function useMarkdownFile(url: string | null) {
  const [preview, setPreview] = useState<{ url: string; source?: string; error?: string } | null>(null);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    fetch(url, { signal: controller.signal, cache: "no-store", credentials: url.startsWith("/api/v1/public/") ? "omit" : "same-origin" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error?.message ?? "Couldn’t load the Markdown preview.");
        if (typeof payload.markdown !== "string") throw new Error("Couldn’t read the Markdown preview.");
        if (!controller.signal.aborted) setPreview({ url, source: payload.markdown });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setPreview({ url, error: error instanceof Error ? error.message : "Couldn’t load the Markdown preview." });
      });
    return () => controller.abort();
  }, [url]);

  return preview?.url === url ? preview : null;
}

export function MarkdownContent({ source }: { source: string }) {
  const html = useMemo(() => {
    try {
      return renderMarkdown(source);
    } catch {
      return null;
    }
  }, [source]);
  if (html === null) return <div className="wl-markdown-file-message">Couldn’t render the Markdown preview.</div>;
  return <div className="wl-markdown-file-preview" dangerouslySetInnerHTML={{ __html: html }} />;
}

export function FilePreview({ preview }: { preview: ReturnType<typeof useMarkdownFile> }) {
  if (!preview) return <div className="wl-markdown-file-message" role="status">Loading Markdown preview…</div>;
  if (preview.error) return <div className="wl-markdown-file-message">{preview.error}</div>;
  return <MarkdownContent source={preview.source ?? ""} />;
}

export function MarkdownPreview({ url }: { url: string }) {
  return <FilePreview preview={useMarkdownFile(url)} />;
}

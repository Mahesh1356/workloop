"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";

export function PdfPreview({ bytes }: { bytes: ArrayBuffer }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    void import("pdfjs-dist").then(async ({ getDocument, PDFWorker }) => {
      if (cancelled) return;
      const port = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
      const worker = PDFWorker.create({ port });
      port.addEventListener("error", () => { if (!cancelled) setError(true); }, { once: true });
      const task = getDocument({ data: bytes.slice(0), worker, maxImageSize: 12_000_000, disableFontFace: true, useSystemFonts: true, useWasm: false });
      cleanup = () => {
        // Don't wait indefinitely for a worker that failed before it could answer.
        void task.destroy().catch(() => {});
        worker.destroy();
        port.terminate();
      };
      const result = await task.promise;
      if (!cancelled) setPdf(result);
    }).catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; cleanup?.(); };
  }, [bytes]);

  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    let render: RenderTask | undefined;
    void pdf.getPage(page).then(async (pdfPage) => {
      const element = canvas.current;
      if (!element || cancelled) return;
      const base = pdfPage.getViewport({ scale: 1 });
      const viewport = pdfPage.getViewport({ scale: Math.min(1000 / base.width, 1600 / base.height, 2) });
      element.width = Math.max(1, Math.floor(viewport.width));
      element.height = Math.max(1, Math.floor(viewport.height));
      render = pdfPage.render({ canvas: element, viewport });
      await render.promise;
    }).catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; render?.cancel(); };
  }, [pdf, page]);

  if (error) return <p role="alert" className="p-4 text-sm text-muted-foreground">This PDF couldn’t be displayed. Open the original to view it.</p>;
  return pdf ? (
    <div className="space-y-3 p-3">
      <div className="flex items-center justify-center gap-3">
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
        <span aria-live="polite" className="text-sm">Page {page} of {pdf.numPages}</span>
        <Button size="sm" variant="outline" disabled={page >= pdf.numPages} onClick={() => setPage(page + 1)}>Next</Button>
      </div>
      <canvas ref={canvas} aria-label={`PDF page ${page}`} role="img" className="mx-auto block max-w-full bg-white" />
    </div>
  ) : <p role="status" className="p-4 text-sm text-muted-foreground">Loading PDF…</p>;
}

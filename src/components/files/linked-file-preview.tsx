"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { ArrowUpRight, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MarkdownContent } from "@/components/docs/markdown-preview";
import { RICH_TEXT_CLASS } from "@/components/editor/rich-text-styles";
import { previewLink } from "@/lib/shared/file-preview";
import { cn } from "@/lib/utils";
import { PdfPreview } from "./pdf-preview";

type FileLink = NonNullable<ReturnType<typeof previewLink>>;
type Preview = { kind: "pdf"; bytes: ArrayBuffer } | { kind: "image"; url: string } | { kind: "markdown" | "text" | "csv"; text: string } | { kind: "error"; message: string };

export function useFileLinkPreview() {
  const [target, setTarget] = useState<(FileLink & { trigger: HTMLAnchorElement }) | null>(null);
  const onLinkClick = (event: MouseEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const trigger = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!(trigger instanceof HTMLAnchorElement) || !event.currentTarget.contains(trigger) || trigger.hasAttribute("download")) return;
    const link = previewLink(trigger.href, location.origin, trigger.textContent?.trim() ?? "");
    if (!link) return;
    event.preventDefault();
    event.stopPropagation();
    setTarget({ ...link, trigger });
  };
  const dialog = target ? <LinkedFilePreview target={target} onClose={() => setTarget(null)} /> : null;
  return { onLinkClick, dialog };
}

function LinkedFilePreview({ target, onClose }: { target: FileLink & { trigger: HTMLAnchorElement }; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[calc(100svh-2rem)] flex-col overflow-hidden sm:max-w-4xl" onCloseAutoFocus={(event) => {
        event.preventDefault();
        target.trigger.focus();
      }}>
        <DialogHeader className="min-w-0 shrink-0 pr-8">
          <DialogTitle className="truncate" title={target.label}>{target.label}</DialogTitle>
          <DialogDescription>File preview</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" asChild>
            <a href={target.href} target="_blank" rel="noopener noreferrer"><ArrowUpRight /> Open original</a>
          </Button>
          {target.local ? <Button size="sm" variant="outline" asChild><a href={`${target.href}?download=1`}><Download /> Download</a></Button> : null}
        </div>
        <div className="min-h-0 overflow-auto rounded-md border bg-muted/30">
          {target.supported
            ? <PreviewBody href={target.href} label={target.label} />
            : <p className="p-4 text-sm text-muted-foreground">This file type or provider needs its own viewer. Open the original to continue.</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PreviewBody({ href, label }: { href: string; label: string }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    void fetch("/api/v1/files/preview", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ href }),
      signal: controller.signal, cache: "no-store",
    }).then(async (response) => {
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Couldn’t load this file.");
      }
      const kind = response.headers.get("x-workloop-preview");
      const bytes = await response.arrayBuffer();
      if (controller.signal.aborted) return;
      if (kind === "pdf") setPreview({ kind, bytes });
      else if (kind === "image") {
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: response.headers.get("x-workloop-file-type") ?? "" }));
        setPreview({ kind, url: objectUrl });
      } else if (kind === "markdown" || kind === "text" || kind === "csv") {
        setPreview({ kind, text: new TextDecoder().decode(bytes) });
      } else throw new Error("This file type can’t be previewed.");
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setPreview({ kind: "error", message: error instanceof Error ? error.message : "Couldn’t load this file." });
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [href]);

  if (!preview) return <p role="status" className="p-4 text-sm text-muted-foreground">Loading preview…</p>;
  if (preview.kind === "error" || imageError) return <p role="alert" className="p-4 text-sm text-muted-foreground">{preview.kind === "error" ? preview.message : "This image couldn’t be displayed."}</p>;
  if (preview.kind === "pdf") return <PdfPreview bytes={preview.bytes} />;
  if (preview.kind === "image") {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={preview.url} alt={label} onError={() => setImageError(true)} className="mx-auto max-h-[65svh] max-w-full object-contain" />;
  }
  if (preview.kind === "markdown") return <div className={cn(RICH_TEXT_CLASS, "p-4")}><MarkdownContent source={preview.text} /></div>;
  return <pre className="overflow-auto whitespace-pre-wrap p-4 text-sm">{preview.text}</pre>;
}

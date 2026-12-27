"use client";

import { Archive, File as FileIcon, FileImage, FileSpreadsheet, FileText, Film, ImageOff, PenTool } from "lucide-react";
import { mediaKind, type MediaKind } from "@/lib/shared/file-rules";
import { cn } from "@/lib/utils";

const ICONS: Record<MediaKind, typeof FileIcon> = {
  image: FileImage,
  video: Film,
  pdf: FileText,
  archive: Archive,
  design: PenTool,
  document: FileSpreadsheet,
  other: FileIcon,
};

const TINT: Record<MediaKind, string> = {
  // Accents only tell file kinds apart (docs/ui-rules.md, Colour); archives stay grey.
  image: "tint-square [--tint:var(--tone-violet)]",
  video: "tint-square [--tint:var(--tone-cyan)]",
  pdf: "tint-square [--tint:var(--tone-pink)]",
  archive: "bg-muted text-muted-foreground",
  design: "tint-square [--tint:var(--tone-violet)]",
  document: "tint-square [--tint:var(--tone-blue)]",
  other: "bg-muted text-muted-foreground",
};

export function fileThumbUrl(id: string) {
  return `/api/v1/files/${id}?thumb=1`;
}

/** Thumbnail for images with a stored preview, otherwise a tinted type icon. */
export function FileThumb({
  id,
  mime,
  fileName,
  hasThumb,
  deleted,
  className,
}: {
  id: string;
  mime: string;
  fileName: string;
  hasThumb: boolean;
  deleted?: boolean;
  className?: string;
}) {
  const kind = mediaKind(mime, fileName);
  if (deleted) {
    return (
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-md border border-dashed bg-muted/50 text-muted-foreground", className)}>
        <ImageOff className="size-4" />
      </span>
    );
  }
  if (hasThumb) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={fileThumbUrl(id)} alt="" loading="lazy" decoding="async" className={cn("size-10 shrink-0 rounded-md border bg-muted object-cover", className)} />
    );
  }
  const Icon = ICONS[kind];
  return (
    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-md", TINT[kind], className)}>
      <Icon className="size-4" />
    </span>
  );
}

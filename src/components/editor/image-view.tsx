"use client";

import { NodeViewWrapper, ReactNodeViewRenderer, type Editor, type ReactNodeViewProps } from "@tiptap/react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { WlImage } from "./schema";

type UploadStorage = { uploading: Set<string> };

/** Local preview addresses of images still uploading in this editor. */
export function uploadingImages(editor: Editor): Set<string> {
  return (editor.storage as unknown as { image: UploadStorage }).image.uploading;
}

function ImageView({ node, editor, selected }: ReactNodeViewProps) {
  const src = String(node.attrs.src ?? "");
  const uploading = uploadingImages(editor).has(src);
  return (
    <NodeViewWrapper as="figure" className="relative my-2 w-fit max-w-full">
      {/* A local preview or a signed-in file address: next/image can't optimise either. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={(node.attrs.alt as string | null) ?? ""}
        title={(node.attrs.title as string | null) ?? undefined}
        loading="lazy"
        draggable={false}
        className={cn(
          "!my-0 block max-h-[480px] max-w-full rounded-md border transition-[filter,opacity] duration-300",
          selected && "ring-2 ring-ring/40",
          uploading && "opacity-60 blur-[1px]",
        )}
      />
      {uploading ? (
        <span role="status" aria-live="polite" className="absolute inset-0 flex items-center justify-center overflow-hidden rounded-md">
          {/* The app's loading shine (globals.css `.skeleton`) over the picture, still for people who turn motion off. */}
          <span aria-hidden className="skeleton absolute inset-0 !bg-transparent" />
          <span className="relative inline-flex items-center gap-1.5 rounded-full bg-background/90 px-2.5 py-1 text-xs font-medium text-foreground shadow-sm">
            <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
            Uploading…
          </span>
        </span>
      ) : null}
    </NodeViewWrapper>
  );
}

/**
 * The image block for ticket and comment editors: the same stored format as
 * WlImage, drawn with an "Uploading…" overlay while its file is on its way.
 */
export const EditorImage = WlImage.extend({
  addStorage() {
    return { uploading: new Set<string>() } satisfies UploadStorage;
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
});

"use client";

import { NodeViewWrapper, ReactNodeViewRenderer, useEditorState, type Editor, type ReactNodeViewProps } from "@tiptap/react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ImageAltBar } from "./image-menu";
import { WlImage } from "./schema";

type UploadStorage = { uploading: Set<string> };

/** Local preview addresses of images still uploading in this editor. */
export function uploadingImages(editor: Editor): Set<string> {
  return (editor.storage as unknown as { image: UploadStorage }).image.uploading;
}

function ImageView({ node, editor, selected, updateAttributes }: ReactNodeViewProps) {
  const src = String(node.attrs.src ?? "");
  const uploading = uploadingImages(editor).has(src);
  // While editing, every image shows its alt text bar, so it's always visible and easy to change.
  const { editable, focused } = useEditorState({ editor, selector: ({ editor: e }) => ({ editable: e.isEditable, focused: e.isFocused }) });
  // A picture at the very start of the text is "selected" as soon as the editor loads,
  // so the selection outline only shows while someone is actually in the editor.
  const active = selected && focused;
  return (
    <NodeViewWrapper as="figure" className={cn("relative my-2 w-fit max-w-full rounded-md", active && "ring-2 ring-ring/40")}>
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
          editable && !uploading && "rounded-b-none",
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
      {editable && !uploading ? (
        <ImageAltBar
          editor={editor}
          alt={(node.attrs.alt as string | null) ?? ""}
          setAlt={(alt) => updateAttributes({ alt })}
        />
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

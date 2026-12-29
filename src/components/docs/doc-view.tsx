"use client";

import { useEffect, useState } from "react";
import { EditorContent, useEditor, type JSONContent } from "@tiptap/react";
import { cn } from "@/lib/utils";
import { useFileLinkPreview } from "@/components/files/linked-file-preview";
import { docSchemaExtensions } from "./doc-schema";
import { DOC_CLASS } from "./doc-styles";
import { InteractiveMarkdownFile } from "./markdown-file-view";

/** Read-only rendering of a page's Tiptap JSON (version previews, pages without live state). */
export function DocView({ content, className }: { content: JSONContent | null | undefined; className?: string }) {
  const { onLinkClick, dialog } = useFileLinkPreview();
  const [extensions] = useState(() => docSchemaExtensions({ readOnly: true, markdownFile: InteractiveMarkdownFile, embedHost: typeof window === "undefined" ? undefined : window.location.hostname }));
  const editor = useEditor({ extensions, content: content ?? { type: "doc", content: [] }, editable: false, immediatelyRender: false });
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.commands.setContent(content ?? { type: "doc", content: [] }, { emitUpdate: false });
  }, [editor, content]);
  return (
    <div className={cn(DOC_CLASS, className)} onClickCapture={onLinkClick}>
      <EditorContent editor={editor} />
      {dialog}
    </div>
  );
}

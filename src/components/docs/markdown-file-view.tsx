"use client";

import { useEffect, useRef, useState } from "react";
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { Fragment } from "@tiptap/pm/model";
import { Download, FileText, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { uploadFile } from "@/lib/client/upload";
import { isMarkdownFile, markdownFileUrl, readMarkdownSource } from "@/lib/shared/markdown-file";
import { markdownContent } from "@/components/editor/markdown";
import { MarkdownFile } from "./markdown-file";
import { FilePreview, MarkdownContent, useMarkdownFile } from "./markdown-preview";

function MarkdownFileView({ editor, extension, getPos, node }: NodeViewProps) {
  const url = markdownFileUrl(node.attrs.fileId);
  const storedSource = node.attrs.sourceLoaded || node.childCount > 0;
  const legacySource = typeof node.attrs.source === "string" ? node.attrs.source : null;
  const original = useMarkdownFile(url && !storedSource && legacySource === null ? `${url}/markdown` : null);
  const fallback = legacySource ?? original?.source;
  const editable = editor.isEditable;
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const docId = extension.options.docId as string | undefined;
  const name = typeof node.attrs.fileName === "string" && node.attrs.fileName ? node.attrs.fileName : "Markdown";

  // Earlier blocks kept their source in an attribute or fetched it from the attachment.
  // Put that source into the editable text once, preserving the original file reference.
  useEffect(() => {
    if (!editable || editor.isDestroyed || storedSource || typeof fallback !== "string") return;
    const pos = getPos();
    if (typeof pos !== "number" || editor.state.doc.nodeAt(pos) !== node) return;
    const { tr, schema } = editor.state;
    const content = markdownContent(schema, fallback);
    tr.replaceWith(pos + 1, pos + node.nodeSize - 1, content.size ? content : schema.nodes.paragraph.create());
    tr.setNodeMarkup(pos, undefined, { ...node.attrs, source: null, sourceLoaded: true });
    editor.view.dispatch(tr);
  }, [editable, editor, fallback, getPos, node, storedSource]);

  const upload = async (file: File) => {
    if (!docId || uploading) return;
    if (!isMarkdownFile(file.name, file.type)) {
      setError("Choose a .md or .markdown file.");
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const [uploaded, source] = await Promise.all([uploadFile(file, { docId }), readMarkdownSource(file)]);
      if (editor.isDestroyed || !editor.isEditable) return;
      const pos = getPos();
      if (typeof pos !== "number") return;
      const current = editor.state.doc.nodeAt(pos);
      if (!current || current.type !== node.type) return;
      if (!current.eq(node)) throw new Error("This block changed during the upload. Try uploading again.");
      const { tr, schema } = editor.state;
      const content = source === null ? Fragment.empty : markdownContent(schema, source);
      tr.replaceWith(pos + 1, pos + current.nodeSize - 1, source !== null && !content.size ? schema.nodes.paragraph.create() : content);
      tr.setNodeMarkup(pos, undefined, {
        ...current.attrs, fileId: uploaded.id, fileName: uploaded.fileName || file.name, source: null, sourceLoaded: source !== null,
      });
      editor.view.dispatch(tr);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Couldn’t upload the Markdown file.");
    } finally {
      setUploading(false);
    }
  };

  const loading = editable && !storedSource && (legacySource !== null || !!(url && !original?.error));
  const showContent = storedSource || (editable && !loading);
  return (
    <NodeViewWrapper className="wl-markdown-file" data-type="markdownFile">
      <div className="wl-markdown-file-header" contentEditable={false}>
        <FileText size={16} aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate" title={name}>{name}</span>
        {editable && docId ? (
          <>
            <Button type="button" size="icon-xs" variant="ghost" disabled={uploading} aria-label="Upload Markdown file" title="Upload Markdown file" onClick={() => input.current?.click()}>
              <Upload aria-hidden="true" />
            </Button>
            <input
              ref={input}
              type="file"
              accept=".md,.markdown,text/markdown,text/x-markdown"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void upload(file);
              }}
            />
          </>
        ) : null}
        {url ? <a href={`${url}?download=1`} aria-label={`Download ${name}`} title="Download original file"><Download size={16} aria-hidden="true" /></a> : null}
      </div>
      <div hidden={!showContent} className="wl-markdown-editor">
        <NodeViewContent role={editable ? "textbox" : undefined} aria-multiline={editable || undefined} aria-label={editable ? "Markdown editor" : undefined} />
      </div>
      {!editable && !storedSource ? (
        legacySource !== null ? <MarkdownContent source={legacySource} />
          : url ? <FilePreview preview={original} /> : null
      ) : null}
      {loading && !uploading ? <div contentEditable={false} className="wl-markdown-file-message" role="status">Loading Markdown…</div> : null}
      {uploading ? <div contentEditable={false} className="wl-markdown-file-message" role="status">Uploading Markdown…</div> : null}
      {error || original?.error ? <div contentEditable={false} className="wl-markdown-file-message" role="alert">{error ?? original?.error}</div> : null}
    </NodeViewWrapper>
  );
}

export const InteractiveMarkdownFile = MarkdownFile.extend({
  addNodeView() {
    return ReactNodeViewRenderer(MarkdownFileView);
  },
});

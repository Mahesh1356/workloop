"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import Placeholder from "@tiptap/extension-placeholder";
import { CharacterCount, Focus } from "@tiptap/extensions";
import { FindAndReplace } from "@tiptap/extension-find-and-replace";
import { InvisibleCharacters } from "@tiptap/extension-invisible-characters";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import { toast } from "sonner";
import { uploadFile } from "@/lib/client/upload";
import { mentionSuggestions, useMentionPeople } from "@/components/editor/mentions";
import { SlashCommand } from "@/components/editor/slash-menu";
import { TableMenu } from "@/components/editor/table-menu";
import { EditorImage } from "@/components/editor/image-view";
import { useItemSheet } from "@/components/items/item-sheet";
import { cn } from "@/lib/utils";
import { useFileLinkPreview } from "@/components/files/linked-file-preview";
import { isMarkdownFile, MARKDOWN_FILE_NODE, readMarkdownSource } from "@/lib/shared/markdown-file";
import { markdownContent, markdownFromClipboard } from "@/components/editor/markdown";
import { docSchemaExtensions, YDOC_FIELD } from "./doc-schema";
import { DOC_CLASS } from "./doc-styles";
import { BlockHandle } from "./block-handle";
import { PICK_IMAGE_EVENT, pickDocImage } from "./doc-help";
import { DocAskBox, docSlashItems, editMath, type DocAsk } from "./doc-blocks";
import { DocFormatBubble } from "./doc-format-bubble";
import { EmojiSuggest } from "./emoji-suggest";
import { finishUploadPreview, showUploadPreview, UploadPlaceholder } from "./upload-placeholder";
import { pastedFiles } from "@/components/editor/paste";
import { InteractiveMarkdownFile } from "./markdown-file-view";
import "./doc-editor.css";
import type { LiveUser } from "./use-live-doc";

export { DOC_CLASS } from "./doc-styles";

const PICK_FILE_EVENT = "wl-doc-pick-file";
const EDIT_MATH_EVENT = "wl-doc-edit-math";
let nextMarkdownUpload = 0;

export type DocEditorProps = {
  docId: string;
  ydoc: Y.Doc;
  awareness: Awareness;
  user: LiveUser | null;
  editable: boolean;
  onEditor?: (e: Editor | null) => void;
  /** Dim everything but the block being written. */
  focusMode?: boolean;
  /** Show spaces, paragraph ends and line breaks. */
  showHidden?: boolean;
  className?: string;
};

/** The full docs editor: collaborative Tiptap with slash menu, mentions, emoji, maths, embeds, tables, images and a bubble toolbar. */
export function DocEditor({ docId, ydoc, awareness, user, editable, onEditor, focusMode = false, showHidden = false, className }: DocEditorProps) {
  useMentionPeople();
  const { onLinkClick, dialog } = useFileLinkPreview();
  const sheet = useItemSheet();
  const fileInput = useRef<HTMLInputElement>(null);
  const anyFileInput = useRef<HTMLInputElement>(null);
  /** The formula or link question shown in a small box at the cursor. */
  const [asking, setAsking] = useState<DocAsk | null>(null);
  const closeAsk = useCallback(() => setAsking(null), []);

  const editorRef = useRef<Editor | null>(null);
  /** Opens the link field in the format bubble (set by FormatBubble). */
  const openLinkRef = useRef<(() => void) | null>(null);

  /**
   * Pictures show at once where they'll go, faded with the loading shine and
   * "Uploading…", and upload side by side while you keep writing. Only this
   * browser sees the preview; everyone gets the image once it's stored.
   */
  const insertImages = useMemo(
    () => async (files: File[], pos?: number) => {
      const images = files.filter((f) => f.type.startsWith("image/") && f.type !== "image/svg+xml");
      const ed = editorRef.current;
      if (!images.length || !ed) return false;
      await Promise.all(
        images.map(async (file) => {
          const id = crypto.randomUUID();
          const preview = URL.createObjectURL(file);
          showUploadPreview(ed, id, preview, pos);
          try {
            const up = await uploadFile(file, { docId });
            finishUploadPreview(ed, id, { type: "image", attrs: { src: up.url, alt: null, fileId: up.id } });
          } catch (e) {
            finishUploadPreview(ed, id, null);
            const msg = e instanceof Error ? e.message : "Upload failed";
            toast.error(/not available/i.test(msg) ? "Image uploads aren't available yet on this server" : `Couldn't upload ${file.name || "the image"}: ${msg}`);
          } finally {
            URL.revokeObjectURL(preview);
          }
        }),
      );
      return true;
    },
    [docId],
  );

  /** Any other file: uploaded, then added as a link with its name. */
  const insertFiles = useMemo(
    () => async (files: File[], pos?: number) => {
      for (const file of files) {
        const t = toast.loading(`Uploading ${file.name}…`);
        try {
          const up = await uploadFile(file, { docId });
          const ed = editorRef.current;
          if (!ed) break;
          const link = { type: "text", text: up.fileName || file.name, marks: [{ type: "link", attrs: { href: up.url } }] };
          const content = [link, { type: "text", text: " " }];
          if (typeof pos === "number") ed.chain().focus().insertContentAt(pos, content).run();
          else ed.chain().focus().insertContent(content).run();
          toast.success("File added", { id: t });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Upload failed";
          toast.error(/not available/i.test(msg) ? "File uploads aren't available yet on this server" : msg, { id: t });
        }
      }
    },
    [docId],
  );

  const insertMarkdownFiles = useCallback(async (files: File[], pos?: number) => {
    const ed = editorRef.current;
    if (!ed?.isEditable) return;
    const id = `markdown-${++nextMarkdownUpload}`;
    showUploadPreview(ed, id, null, pos);
    const nodes = await Promise.all(files.map(async (file) => {
      try {
        const [up, source] = await Promise.all([uploadFile(file, { docId }), readMarkdownSource(file)]);
        return {
          type: MARKDOWN_FILE_NODE,
          attrs: { fileId: up.id, fileName: up.fileName || file.name, sourceLoaded: source !== null },
          content: source !== null ? markdownContent(ed.schema, source).toJSON() ?? [{ type: "paragraph" }] : [],
        };
      } catch (error) {
        toast.error(`Couldn't upload ${file.name}: ${error instanceof Error ? error.message : "Upload failed"}`);
        return null;
      }
    }));
    const content = nodes.filter((node) => node !== null);
    finishUploadPreview(ed, id, ed.isEditable && content.length ? content : null);
  }, [docId]);

  /** Pictures and Markdown get blocks. Other attachments stay as links. */
  const addFiles = useMemo(
    () => (files: File[], pos?: number) => {
      const isMarkdown = (f: File) => isMarkdownFile(f.name, f.type);
      const isPicture = (f: File) => !isMarkdown(f) && f.type.startsWith("image/") && f.type !== "image/svg+xml";
      const pictures = files.filter(isPicture);
      const markdown = files.filter(isMarkdown);
      const others = files.filter((f) => !isPicture(f) && !isMarkdown(f));
      if (pictures.length) void insertImages(pictures, pos);
      if (markdown.length) void insertMarkdownFiles(markdown, pos);
      if (others.length) void insertFiles(others, pos);
    },
    [insertImages, insertFiles, insertMarkdownFiles],
  );

  const [extensions] = useState(() => [
    ...docSchemaExtensions({
      image: EditorImage,
      markdownFile: InteractiveMarkdownFile.configure({ docId }),
      collaborative: true,
      suggestions: mentionSuggestions("wl-doc"),
      embedHost: typeof window === "undefined" ? undefined : window.location.hostname,
      scrollParent: () => document.getElementById("doc-scroll") ?? window,
      // A click on a formula opens it for editing (handled below, where the editor is known).
      onMathClick: (node, pos, kind) =>
        window.dispatchEvent(new CustomEvent(EDIT_MATH_EVENT, { detail: { docId, latex: String(node.attrs.latex ?? ""), pos, kind } })),
    }),
    // Writing help: find and replace, word count, focus mode, hidden characters, ":" emoji.
    FindAndReplace.configure({ injectCSS: false }),
    CharacterCount,
    Focus.configure({ className: "has-focus", mode: "shallowest" }),
    InvisibleCharacters.configure({ visible: false, injectCSS: false }),
    EmojiSuggest,
    UploadPlaceholder,
    // A hint on whichever empty line the cursor is on (list, to-do and quote wording comes from doc-editor.css).
    Placeholder.configure({
      placeholder: ({ editor: ed, node }) => {
        if (node.type.name === "heading") return `Heading ${(node.attrs.level as number) ?? 1}`;
        if (node.type.name === "codeBlock") return "Code";
        if (ed.isEmpty) return "Start writing, or type / for commands, @ to mention someone, # to link a ticket…";
        return "Type / for commands, @ to mention, # to link a ticket…";
      },
      showOnlyCurrent: true,
      includeChildren: true,
    }),
    Collaboration.configure({ document: ydoc, field: YDOC_FIELD }),
    CollaborationCaret.configure({ provider: { awareness }, user: user ? { name: user.name, color: user.color } : { name: "Someone", color: "#a1a1aa" } }),
    SlashCommand(() => docSlashItems({
      pickImage: () => pickDocImage(docId),
      pickFile: () => window.dispatchEvent(new CustomEvent(PICK_FILE_EVENT, { detail: docId })),
      ask: setAsking,
    })),
  ]);

  const editor = useEditor({
    extensions,
    editable,
    immediatelyRender: false,
    editorProps: {
      attributes: { class: "min-h-[50vh] pb-32 outline-none", spellcheck: "true", "aria-label": "Page content" },
      handlePaste: (view, event) => {
        const clipboardFiles = Array.from(event.clipboardData?.files ?? []);
        if (clipboardFiles.some((file) => isMarkdownFile(file.name, file.type))) {
          addFiles(clipboardFiles);
          return true;
        }
        const files = pastedFiles(event.clipboardData);
        if (files.length) {
          addFiles(files);
          return true;
        }
        if (view.state.selection.$from.parent.type.spec.code) return false;
        const { $from } = view.state.selection;
        let depth = $from.depth;
        while (depth > 0 && $from.node(depth).type.name !== MARKDOWN_FILE_NODE) depth--;
        const inMarkdown = depth > 0;
        const html = markdownFromClipboard(event.clipboardData, inMarkdown);
        return html ? view.pasteHTML(html) : false;
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false;
        const files = Array.from(event.dataTransfer?.files ?? []);
        if (!files.length) return false;
        event.preventDefault();
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        addFiles(files, pos);
        return true;
      },
    },
  });

  useEffect(() => {
    editorRef.current = editor;
    onEditor?.(editor);
    return () => onEditor?.(null);
  }, [editor, onEditor]);

  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (showHidden) editor.commands.showInvisibleCharacters();
    else editor.commands.hideInvisibleCharacters();
  }, [editor, showHidden]);

  // "/image" and "/file" in the slash menu ask for the file chooser.
  useEffect(() => {
    const onPick = (e: Event) => {
      if ((e as CustomEvent).detail === docId) fileInput.current?.click();
    };
    const onPickFile = (e: Event) => {
      if ((e as CustomEvent).detail === docId) anyFileInput.current?.click();
    };
    window.addEventListener(PICK_IMAGE_EVENT, onPick);
    window.addEventListener(PICK_FILE_EVENT, onPickFile);
    return () => {
      window.removeEventListener(PICK_IMAGE_EVENT, onPick);
      window.removeEventListener(PICK_FILE_EVENT, onPickFile);
    };
  }, [docId]);

  useEffect(() => {
    if (!editor) return;
    const onEdit = (e: Event) => {
      const d = (e as CustomEvent<{ docId: string; latex: string; pos: number; kind: "inline" | "block" }>).detail;
      if (d.docId === docId) editMath(editor, setAsking, d.latex, d.pos, d.kind);
    };
    window.addEventListener(EDIT_MATH_EVENT, onEdit);
    return () => window.removeEventListener(EDIT_MATH_EVENT, onEdit);
  }, [editor, docId]);

  useEffect(() => {
    if (editor && user && !editor.isDestroyed) editor.commands.updateUser({ name: user.name, color: user.color });
  }, [editor, user]);

  return (
    <div
      className={cn(DOC_CLASS, "relative", focusMode && "wl-focus-mode", className)}
      onClickCapture={onLinkClick}
      onKeyDownCapture={(e) => {
        // Cmd/Ctrl+K with text selected adds a link (otherwise it stays the app's search).
        if (editable && e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && editor && !editor.state.selection.empty && openLinkRef.current) {
          e.preventDefault();
          e.stopPropagation();
          openLinkRef.current();
        }
      }}
      onClick={(e) => {
        const el = (e.target as HTMLElement).closest(".wl-mention[data-kind=item]");
        if (el && (!editable || e.metaKey || e.ctrlKey)) {
          const m = /^([A-Za-z][A-Za-z0-9]{1,5})-(\d+)$/.exec(el.getAttribute("data-label") ?? "");
          if (m) {
            e.preventDefault();
            sheet.open(m[1]!.toUpperCase(), Number(m[2]));
          }
        }
      }}
    >
      {editor && editable ? <DocFormatBubble editor={editor} openLinkRef={openLinkRef} /> : null}
      {editor && asking ? <DocAskBox key={asking.title + (asking.initial ?? "")} editor={editor} ask={asking} onClose={closeAsk} /> : null}
      {editor && editable ? <BlockHandle editor={editor} /> : null}
      {editor && editable ? <TableMenu editor={editor} pluginKey="wlDocTable" /> : null}
      <EditorContent editor={editor} />
      {dialog}
      <input
        ref={fileInput}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void insertImages(files);
        }}
      />
      <input
        ref={anyFileInput}
        type="file"
        multiple
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          addFiles(files);
        }}
      />
    </div>
  );
}


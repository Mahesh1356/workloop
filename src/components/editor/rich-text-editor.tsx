"use client";

import { useCallback, useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import { EditorContent, useEditor, useEditorState, type Editor, type JSONContent } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import Placeholder from "@tiptap/extension-placeholder";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { toast } from "sonner";
import { Bold, Code, Heading2, Heading3, Italic, Link2, List, ListChecks, ListOrdered, Quote, Strikethrough } from "lucide-react";
import { cn } from "@/lib/utils";
import { richTextExtensions } from "./schema";
import { EditorImage, uploadingImages } from "./image-view";
import { mentionSuggestions, useMentionPeople } from "./mentions";
import { SlashCommand, slashItems } from "./slash-menu";
import { TableMenu } from "./table-menu";
import { pastedFiles } from "./paste";
import { EditorToolbar, LinkField } from "./toolbar";
import { ToolButton, ToolDivider } from "./tool-button";

/**
 * Typography for Tiptap content (editor and read-only view). Exported so other
 * editors (docs) can share the same look.
 */
type PlaceholderStore = { storage: unknown };
/** The current placeholder, kept on the editor so the Placeholder extension sees changes. */
function storePlaceholder(editor: PlaceholderStore, value: string | undefined) {
  (editor.storage as { wlPlaceholder?: string }).wlPlaceholder = value;
}
function storedPlaceholder(editor: PlaceholderStore): string | undefined {
  return (editor.storage as { wlPlaceholder?: string }).wlPlaceholder;
}

export const RICH_TEXT_CLASS = cn(
  "text-sm leading-relaxed text-foreground break-words",
  "[&_img]:my-2 [&_img]:max-h-[480px] [&_img]:max-w-full [&_img]:rounded-md [&_img]:border [&_img.ProseMirror-selectednode]:ring-2 [&_img.ProseMirror-selectednode]:ring-ring/40",
  "[&_.ProseMirror]:outline-none [&_.ProseMirror]:min-h-[inherit]",
  "[&_p]:my-1.5 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0",
  "[&_h1]:mt-5 [&_h1]:mb-2 [&_h1]:text-xl [&_h1]:font-semibold [&_h1]:tracking-tight",
  "[&_h2]:mt-4 [&_h2]:mb-1.5 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:tracking-tight",
  "[&_h3]:mt-3 [&_h3]:mb-1 [&_h3]:text-base [&_h3]:font-semibold",
  "[&_ul]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-0.5 [&_li>p]:my-0",
  "[&_ul[data-type=taskList]]:list-none [&_ul[data-type=taskList]]:pl-0.5",
  "[&_ul[data-type=taskList]>li]:flex [&_ul[data-type=taskList]>li]:items-start [&_ul[data-type=taskList]>li]:gap-2",
  "[&_ul[data-type=taskList]>li>label]:mt-[3px] [&_ul[data-type=taskList]>li>label]:shrink-0 [&_ul[data-type=taskList]>li>div]:flex-1",
  "[&_ul[data-type=taskList]>li_input]:size-3.5 [&_ul[data-type=taskList]>li_input]:accent-primary [&_ul[data-type=taskList]>li_input]:cursor-pointer",
  "[&_li[data-checked=true]>div]:text-muted-foreground [&_li[data-checked=true]>div]:line-through",
  // Quiet supporting colours from the theme: muted surfaces, grey lines, softer secondary text.
  "[&_blockquote]:my-2 [&_blockquote]:border-l-[3px] [&_blockquote]:border-foreground/15 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground",
  "[&_code]:rounded [&_code]:border [&_code]:border-border/70 [&_code]:bg-muted [&_code]:px-1 [&_code]:py-px [&_code]:font-mono [&_code]:text-[0.85em] [&_code]:text-foreground/85",
  "[&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:border [&_pre]:border-border/70 [&_pre]:bg-muted [&_pre]:p-3 [&_pre]:font-mono [&_pre]:text-xs [&_pre]:text-foreground/90 [&_pre_code]:border-0 [&_pre_code]:bg-transparent [&_pre_code]:p-0",
  "[&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-2 [&_a]:decoration-muted-foreground/50 hover:[&_a]:decoration-foreground",
  "[&_hr]:my-4 [&_hr]:border-border",
  "[&_li::marker]:text-muted-foreground",
  "[&_table]:my-2 [&_table]:w-full [&_table]:border-collapse [&_table]:text-sm [&_table]:table-fixed [&_.tableWrapper]:overflow-x-auto",
  "[&_td]:border [&_td]:px-2.5 [&_td]:py-1.5 [&_td]:align-top [&_th]:border [&_th]:bg-muted [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-medium [&_th]:text-muted-foreground",
  "[&_td>p]:my-0 [&_th>p]:my-0 [&_.selectedCell]:bg-accent",
  // @person and #ticket chips are coloured in globals.css (.wl-mention).
  "[&_p.is-editor-empty:first-child::before]:pointer-events-none [&_p.is-editor-empty:first-child::before]:float-left [&_p.is-editor-empty:first-child::before]:h-0",
  "[&_p.is-editor-empty:first-child::before]:text-muted-foreground/70 [&_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]",
);

/** Image types the editor uploads (SVG is left out: it can carry scripts). */
const IMAGE_ACCEPT = "image/png,image/jpeg,image/gif,image/webp";
/** "/image" asks its own editor (by id) to open the file chooser. */
const PICK_IMAGE = "wl:rte-pick-image";

/** Resolves once the image at `src` is loaded (or failed, or after a few seconds), so swapping it in doesn't flash. */
function preload(src: string) {
  return new Promise<void>((resolve) => {
    const img = new window.Image();
    const done = () => resolve();
    img.onload = done;
    img.onerror = done;
    setTimeout(done, 8000);
    img.src = src;
  });
}

/**
 * Where the formatting toolbar shows:
 * - "bubble": only a small menu over selected text (the default);
 * - "fixed": a toolbar above the text, always visible (the new-ticket form);
 * - "focus": the toolbar above the text while the editor is being used (descriptions, comments).
 */
export type ToolbarMode = "bubble" | "fixed" | "focus";

export type RichTextEditorProps = {
  value?: JSONContent | null;
  /** Every real edit. `changed` is true when the text differs from `value` (what's saved). */
  onChange?: (json: JSONContent, editor: Editor, changed: boolean) => void;
  /** Accessible name for the editing area (defaults to the placeholder). */
  ariaLabel?: string;
  onBlur?: (json: JSONContent, editor: Editor) => void;
  /** Cmd/Ctrl + Enter */
  onSubmit?: () => void;
  placeholder?: string;
  readOnly?: boolean;
  autoFocus?: boolean;
  className?: string;
  /** Extra classes for the editable area (e.g. min height). */
  contentClassName?: string;
  editorRef?: Ref<Editor | null>;
  /** Called when a #ticket mention is clicked in read-only mode. */
  onItemMentionClick?: (label: string) => void;
  /** Upload a pasted, dropped or chosen image and return its address; turns on images. */
  onUploadImage?: (file: File) => Promise<{ src: string; fileId?: string | null }>;
  /** True while images are uploading (don't save until it's false: the text still has local previews). */
  onUploadingChange?: (uploading: boolean) => void;
  toolbar?: ToolbarMode;
};

/**
 * Reusable rich-text editor (ticket descriptions, comments): markdown
 * shortcuts, links, checklists, tables, images, @people and #ticket mentions,
 * a "/" menu for blocks and a formatting toolbar. Value is Tiptap JSON with
 * the same structure as docs pages.
 */
export function RichTextEditor({
  value,
  onChange,
  ariaLabel,
  onBlur,
  onSubmit,
  placeholder = "Write something… Type / for tables and more, @ to mention people, # to link tickets",
  readOnly = false,
  autoFocus = false,
  className,
  contentClassName,
  editorRef,
  onItemMentionClick,
  onUploadImage,
  onUploadingChange,
  toolbar = "bubble",
}: RichTextEditorProps) {
  useMentionPeople();
  const changeRef = useRef(onChange);
  const baselineRef = useRef<string | null>(null);
  /** `value` as the editor holds it (Tiptap normalises content), to tell edits from the saved text. */
  const savedRef = useRef<string | null>(null);
  const blurRef = useRef(onBlur);
  const uploadRef = useRef(onUploadImage);
  const editorInstance = useRef<Editor | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadingChangeRef = useRef(onUploadingChange);
  useEffect(() => {
    changeRef.current = onChange;
    blurRef.current = onBlur;
    uploadRef.current = onUploadImage;
    uploadingChangeRef.current = onUploadingChange;
  });
  /** How many images are uploading right now. */
  const [uploads, setUploads] = useState(0);
  useEffect(() => {
    uploadingChangeRef.current?.(uploads > 0);
  }, [uploads]);

  /**
   * Swap the image showing local preview `src` for its stored file, or take it
   * out (`next` null). Not an undo step. Reported as an edit even when the
   * editor isn't focused, since it finishes an edit made here.
   */
  const swapImage = useRef((src: string, next: { src: string; fileId: string | null } | null) => {
    const ed = editorInstance.current;
    if (!ed || ed.isDestroyed) return;
    const { tr } = ed.state;
    ed.state.doc.descendants((node, at) => {
      if (node.type.name !== "image" || node.attrs.src !== src) return;
      const from = tr.mapping.map(at);
      if (next) tr.setNodeMarkup(from, undefined, { ...node.attrs, ...next });
      else tr.delete(from, tr.mapping.map(at + node.nodeSize));
    });
    if (!tr.docChanged) return;
    ed.view.dispatch(tr.setMeta("addToHistory", false));
    if (!ed.isFocused) {
      const json = ed.getJSON();
      changeRef.current?.(json, ed, JSON.stringify(json) !== savedRef.current);
    }
  }).current;

  /**
   * Put images where they were pasted, dropped or chosen straight away, from a
   * local preview with an "Uploading…" overlay, and upload them in the
   * background while the person keeps writing.
   */
  const insertImages = useRef((files: File[], pos?: number) => {
    const upload = uploadRef.current;
    const ed = editorInstance.current;
    const images = files.filter((f) => f.type.startsWith("image/") && f.type !== "image/svg+xml");
    if (!upload || !ed || ed.isDestroyed || !images.length) return false;
    const uploading = uploadingImages(ed);
    const items = images.map((file) => ({ file, src: URL.createObjectURL(file) }));
    for (const it of items) uploading.add(it.src);
    const nodes = items.map((it) => ({ type: "image", attrs: { src: it.src, alt: null, fileId: null } }));
    const chain = ed.chain().focus();
    (typeof pos === "number" ? chain.insertContentAt(pos, nodes) : chain.insertContent(nodes)).run();
    // Inserting leaves the last image selected, so the next key typed would replace it.
    // Put the cursor in the text after the images instead, adding a line if there's none.
    const { selection } = ed.state;
    if (selection instanceof NodeSelection) {
      const after = selection.$to.nodeAfter;
      if (after?.isTextblock) ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, selection.to + 1)));
      else ed.commands.createParagraphNear();
    }
    setUploads((n) => n + items.length);
    for (const { file, src } of items) {
      upload(file)
        .then(async (up) => {
          await preload(up.src);
          swapImage(src, { src: up.src, fileId: up.fileId ?? null });
        })
        .catch((e: unknown) => {
          swapImage(src, null);
          toast.error(e instanceof Error ? e.message : `Couldn't upload ${file.name || "the image"}`);
        })
        .finally(() => {
          uploading.delete(src);
          URL.revokeObjectURL(src);
          setUploads((n) => n - 1);
        });
    }
    return true;
  }).current;
  const pickImage = useCallback(() => fileInput.current?.click(), []);
  const pickerId = useId();
  useEffect(() => {
    const onPick = (e: Event) => {
      if ((e as CustomEvent).detail !== pickerId) return;
      if (uploadRef.current) pickImage();
      else toast.error("Images can't be added here");
    };
    document.addEventListener(PICK_IMAGE, onPick);
    return () => document.removeEventListener(PICK_IMAGE, onPick);
  }, [pickerId, pickImage]);

  // Built once per editor. The "/" menu stays attached: it only opens while typing, so it
  // does nothing while read-only and works as soon as the editor becomes editable.
  const [extensions] = useState(() => {
    const blocks = slashItems(() => document.dispatchEvent(new CustomEvent(PICK_IMAGE, { detail: pickerId })));
    return [...richTextExtensions({ readOnly, suggestions: mentionSuggestions("wl"), image: EditorImage }), // The placeholder can change after the editor is built (edit rights load late), so it's read
      // from the editor's storage, which the effect below keeps current.
      Placeholder.configure({ placeholder: ({ editor: ed }) => storedPlaceholder(ed) ?? placeholder }), SlashCommand(() => blocks)];
  });

  const editor = useEditor({
    extensions,
    content: value ?? "",
    editable: !readOnly,
    immediatelyRender: false,
    autofocus: autoFocus ? "end" : false,
    editorProps: {
      attributes: {
        class: cn("min-h-[inherit]", contentClassName ?? ""),
        spellcheck: readOnly ? "false" : "true",
        "aria-label": ariaLabel ?? (readOnly ? "Content" : (placeholder ?? "Text editor")),
        ...(readOnly ? {} : { "aria-multiline": "true", role: "textbox" }),
      },
      handlePaste: (_view, event) => {
        if (!uploadRef.current) return false;
        const files = pastedFiles(event.clipboardData);
        if (!files.some((f) => f.type.startsWith("image/"))) return false;
        insertImages(files);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved || !uploadRef.current) return false;
        const files = Array.from(event.dataTransfer?.files ?? []);
        if (!files.some((f) => f.type.startsWith("image/"))) return false;
        event.preventDefault();
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        insertImages(files, pos);
        return true;
      },
    },
    // Tiptap normalises loaded content and can fire an update without a real edit;
    // only report changes that differ from the last known document.
    onCreate: ({ editor }) => {
      baselineRef.current = savedRef.current = JSON.stringify(editor.getJSON());
    },
    onUpdate: ({ editor }) => {
      const json = editor.getJSON();
      const s = JSON.stringify(json);
      if (s === baselineRef.current) return;
      baselineRef.current = s;
      // Changes made while nobody is typing here (content loading, normalising) are not edits.
      if (!editor.isFocused) return;
      changeRef.current?.(json, editor, s !== savedRef.current);
    },
    onBlur: ({ editor }) => blurRef.current?.(editor.getJSON(), editor),
  });

  // Redraw the placeholder (and the screen-reader name) when it changes.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    storePlaceholder(editor, placeholder);
    if (!ariaLabel) editor.view.dom.setAttribute("aria-label", readOnly ? "Content" : (placeholder ?? "Text editor"));
    editor.view.dispatch(editor.state.tr.setMeta("addToHistory", false));
  }, [editor, placeholder, ariaLabel, readOnly]);

  // Expose the instance (e.g. to clear a comment box after sending).
  useImperativeHandle<Editor | null, Editor | null>(editorRef, () => editor, [editor]);
  useEffect(() => {
    editorInstance.current = editor;
  }, [editor]);

  useEffect(() => {
    editor?.setEditable(!readOnly);
  }, [editor, readOnly]);

  // Follow outside changes (another person saved) while not being edited here and holding no
  // unsaved edits. When `value` becomes what the editor already shows (it was just saved from
  // here), that's the saved text now.
  useEffect(() => {
    if (!editor) return;
    const next = value ?? { type: "doc", content: [] };
    const current = JSON.stringify(editor.getJSON());
    if (current === JSON.stringify(next)) savedRef.current = current;
    else if (!editor.isFocused && current === savedRef.current) {
      editor.commands.setContent(next, { emitUpdate: false });
      baselineRef.current = savedRef.current = JSON.stringify(editor.getJSON());
    }
  }, [editor, value]);

  const editing = !!editor && !readOnly;
  return (
    <div
      className={cn(RICH_TEXT_CLASS, "group/rte relative", className)}
      onKeyDownCapture={(e) => {
        // Cmd/Ctrl + Enter submits (before ProseMirror turns it into a line break).
        if (onSubmit && e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          e.stopPropagation();
          onSubmit();
        }
      }}
      onClick={(e) => {
        const el = (e.target as HTMLElement).closest(".wl-mention[data-kind=item]");
        if (el && onItemMentionClick && (readOnly || e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          onItemMentionClick(el.getAttribute("data-label") ?? "");
        }
      }}
    >
      {editing && toolbar !== "bubble" ? (
        <EditorToolbar
          editor={editor}
          onPickImage={onUploadImage ? pickImage : undefined}
          className={cn("sticky top-0 z-10 -mx-1 mb-2 bg-background", toolbar === "focus" && "hidden group-focus-within/rte:flex")}
        />
      ) : null}
      {editing && toolbar === "bubble" ? <SelectionMenu editor={editor} /> : null}
      {editing ? <TableMenu editor={editor} /> : null}
      <EditorContent editor={editor} className="min-h-[inherit]" />
      {editing && onUploadImage ? (
        <input
          ref={fileInput}
          type="file"
          accept={IMAGE_ACCEPT}
          multiple
          className="hidden"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            insertImages(files);
          }}
        />
      ) : null}
    </div>
  );
}

/** Read-only rendering of Tiptap JSON with the same look as the editor. */
export function RichTextView({ value, className, onItemMentionClick }: { value: JSONContent | null | undefined; className?: string; onItemMentionClick?: (label: string) => void }) {
  if (!value || !Array.isArray(value.content) || value.content.length === 0) return null;
  return <RichTextEditor value={value} readOnly className={className} onItemMentionClick={onItemMentionClick} />;
}

/** True when the document has no visible content. */
export function isEmptyDoc(doc: JSONContent | null | undefined): boolean {
  if (!doc?.content?.length) return true;
  const walk = (n: JSONContent): boolean => {
    if (n.type === "text" && n.text?.trim()) return false;
    if (n.type && ["mention", "image", "horizontalRule", "taskItem", "table"].includes(n.type)) return false;
    return (n.content ?? []).every(walk);
  };
  return walk(doc);
}

/** Small menu over selected text (editors without the full toolbar). */
function SelectionMenu({ editor }: { editor: Editor }) {
  const [linkMode, setLinkMode] = useState(false);
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      link: e.isActive("link"),
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      task: e.isActive("taskList"),
      quote: e.isActive("blockquote"),
    }),
  });
  return (
    <BubbleMenu
      editor={editor}
      options={{ placement: "top", offset: 8 }}
      shouldShow={({ editor: e, from, to }) => e.isEditable && from !== to && !e.isActive("codeBlock") && !e.isActive("image")}
      className="z-50 flex items-center gap-0.5 rounded-lg border bg-popover p-1 shadow-lg"
    >
      {linkMode ? (
        <LinkField editor={editor} onDone={() => setLinkMode(false)} />
      ) : (
        <>
          <ToolButton label="Bold" active={s.bold} onClick={() => editor.chain().focus().toggleBold().run()}>
            <Bold />
          </ToolButton>
          <ToolButton label="Italic" active={s.italic} onClick={() => editor.chain().focus().toggleItalic().run()}>
            <Italic />
          </ToolButton>
          <ToolButton label="Strikethrough" active={s.strike} onClick={() => editor.chain().focus().toggleStrike().run()}>
            <Strikethrough />
          </ToolButton>
          <ToolButton label="Inline code" active={s.code} onClick={() => editor.chain().focus().toggleCode().run()}>
            <Code />
          </ToolButton>
          <ToolButton label="Link" active={s.link} onClick={() => setLinkMode(true)}>
            <Link2 />
          </ToolButton>
          <ToolDivider />
          <ToolButton label="Heading" active={s.h2} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>
            <Heading2 />
          </ToolButton>
          <ToolButton label="Subheading" active={s.h3} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}>
            <Heading3 />
          </ToolButton>
          <ToolButton label="Bulleted list" active={s.bullet} onClick={() => editor.chain().focus().toggleBulletList().run()}>
            <List />
          </ToolButton>
          <ToolButton label="Numbered list" active={s.ordered} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
            <ListOrdered />
          </ToolButton>
          <ToolButton label="Checklist" active={s.task} onClick={() => editor.chain().focus().toggleTaskList().run()}>
            <ListChecks />
          </ToolButton>
          <ToolButton label="Quote" active={s.quote} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
            <Quote />
          </ToolButton>
        </>
      )}
    </BubbleMenu>
  );
}

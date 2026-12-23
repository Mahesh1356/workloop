"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { EditorContent, ReactRenderer, useEditor, useEditorState, type Editor, type JSONContent } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Mention from "@tiptap/extension-mention";
import { PluginKey } from "@tiptap/pm/state";
import Image from "@tiptap/extension-image";
import { toast } from "sonner";
import type { SuggestionOptions, SuggestionProps } from "@tiptap/suggestion";
import {
  Bold,
  Code,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Quote,
  Strikethrough,
  Check,
  X,
} from "lucide-react";
import { get } from "@/lib/client/api";
import { usePeople } from "@/lib/client/hooks";
import type { PersonLite } from "@/lib/client/types";
import { cn } from "@/lib/utils";
import { MentionList, type MentionItem, type MentionListHandle } from "./mention-list";

/**
 * Typography for Tiptap content (editor and read-only view). Exported so other
 * editors (docs) can share the same look.
 */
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
  "[&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground",
  "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em]",
  "[&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-3 [&_pre]:font-mono [&_pre]:text-xs [&_pre_code]:bg-transparent [&_pre_code]:p-0",
  "[&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 [&_a]:decoration-primary/40 hover:[&_a]:decoration-primary",
  "[&_hr]:my-4 [&_hr]:border-border",
  "[&_.wl-mention]:rounded [&_.wl-mention]:bg-primary/10 [&_.wl-mention]:px-1 [&_.wl-mention]:py-px [&_.wl-mention]:font-medium [&_.wl-mention]:text-primary",
  "[&_.wl-mention[data-kind=item]]:cursor-pointer [&_.wl-mention[data-kind=item]]:bg-muted [&_.wl-mention[data-kind=item]]:text-foreground",
  "[&_p.is-editor-empty:first-child::before]:pointer-events-none [&_p.is-editor-empty:first-child::before]:float-left [&_p.is-editor-empty:first-child::before]:h-0",
  "[&_p.is-editor-empty:first-child::before]:text-muted-foreground/70 [&_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]",
);

/** Mention node with a `kind` attribute: "user" (@person) or "item" (#ticket). */
const WlMention = Mention.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      kind: {
        default: "user",
        parseHTML: (el: HTMLElement) => el.getAttribute("data-kind") ?? "user",
        renderHTML: (attrs: { kind?: string }) => ({ "data-kind": attrs.kind ?? "user" }),
      },
    };
  },
});

type SearchHit = { type: string; id: string; key: string | null; title: string };

function makeRender(char: string) {
  return () => {
    let renderer: ReactRenderer<MentionListHandle, { items: MentionItem[]; command: (i: MentionItem) => void; char: string }> | null = null;
    let box: HTMLDivElement | null = null;
    const place = (rect?: DOMRect | null) => {
      if (!box || !rect) return;
      const h = box.offsetHeight || 280;
      const below = rect.bottom + 6 + h < window.innerHeight;
      // A transformed ancestor (centered dialog) becomes the containing block for position: fixed.
      const host = box.parentElement;
      const origin = host && host !== document.body && getComputedStyle(host).transform !== "none" ? host.getBoundingClientRect() : { top: 0, left: 0 };
      box.style.top = `${(below ? rect.bottom + 6 : Math.max(8, rect.top - h - 6)) - origin.top}px`;
      box.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 300)) - origin.left}px`;
    };
    const cleanup = () => {
      renderer?.destroy();
      box?.remove();
      renderer = null;
      box = null;
    };
    return {
      onStart: (props: SuggestionProps<MentionItem>) => {
        renderer = new ReactRenderer(MentionList, {
          props: { items: props.items, command: (i: MentionItem) => props.command(i), char },
          editor: props.editor,
        });
        box = document.createElement("div");
        box.style.position = "fixed";
        box.style.zIndex = "80";
        box.style.pointerEvents = "auto";
        box.appendChild(renderer.element);
        // Inside a dialog/sheet, mount within it so clicks don't count as "outside".
        const host = props.editor.view.dom.closest("[role=dialog]") ?? document.body;
        host.appendChild(box);
        place(props.clientRect?.());
      },
      onUpdate: (props: SuggestionProps<MentionItem>) => {
        renderer?.updateProps({ items: props.items, command: (i: MentionItem) => props.command(i), char });
        place(props.clientRect?.());
      },
      onKeyDown: ({ event }: { event: KeyboardEvent }) => {
        if (event.key === "Escape") {
          cleanup();
          return true;
        }
        return renderer?.ref?.onKeyDown(event) ?? false;
      },
      onExit: cleanup,
    };
  };
}

type BuildOpts = { placeholder: string; readOnly: boolean };

/** People for @mentions, shared by all editors (refreshed by whichever editor last saw the list). */
let mentionPeople: PersonLite[] = [];

/** Extensions are built once per editor instance (they read live values through getters). */
/** Image with the stored file's id, so pasted screenshots stay linked to the ticket's attachment. */
const TicketImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      fileId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("data-file-id"),
        renderHTML: (attrs: { fileId?: string | null }) => (attrs.fileId ? { "data-file-id": attrs.fileId } : {}),
      },
    };
  },
});

function buildExtensions({ placeholder, readOnly }: BuildOpts) {
  const userSuggestion: Omit<SuggestionOptions<MentionItem>, "editor"> = {
    char: "@",
    pluginKey: new PluginKey("wl-mention-user"),
    items: ({ query }) => {
      const q = query.toLowerCase();
      return mentionPeople
        .filter((p) => !q || p.display_name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q))
        .slice(0, 8)
        .map((p) => ({ id: p.user_id, label: p.display_name, kind: "user" as const, detail: p.email, avatar_path: p.avatar_path }));
    },
    render: makeRender("@"),
  };
  const itemSuggestion: Omit<SuggestionOptions<MentionItem>, "editor"> = {
    char: "#",
    pluginKey: new PluginKey("wl-mention-item"),
    items: async ({ query }) => {
      if (!query.trim()) return [];
      try {
        const r = await get<{ results: SearchHit[] }>(`/search?q=${encodeURIComponent(query)}&limit=8`);
        return r.results
          .filter((h) => h.type === "work_item" && h.key)
          .map((h) => ({ id: h.id, label: h.key!, kind: "item" as const, detail: h.title }));
      } catch {
        return [];
      }
    },
    render: makeRender("#"),
  };
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: {
        openOnClick: readOnly,
        autolink: true,
        defaultProtocol: "https",
        HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
      },
    }),
    Placeholder.configure({ placeholder }),
    TicketImage.configure({ inline: false, allowBase64: false, HTMLAttributes: { loading: "lazy" } }),
    TaskList,
    TaskItem.configure({ nested: true }),
    WlMention.configure({
      HTMLAttributes: { class: "wl-mention" },
      renderText: ({ node }) => `${node.attrs.kind === "item" ? "" : "@"}${node.attrs.label ?? node.attrs.id}`,
      renderHTML: ({ node, options }) => [
        "span",
        { ...options.HTMLAttributes, "data-type": "mention", "data-id": node.attrs.id, "data-label": node.attrs.label, "data-kind": node.attrs.kind },
        `${node.attrs.kind === "item" ? "" : "@"}${node.attrs.label ?? node.attrs.id}`,
      ],
      suggestions: [userSuggestion, itemSuggestion],
    }),
  ];
}

export type RichTextEditorProps = {
  value?: JSONContent | null;
  onChange?: (json: JSONContent, editor: Editor) => void;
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
  /** Upload a pasted or dropped image and return its address; turns on image paste. */
  onUploadImage?: (file: File) => Promise<{ src: string; fileId?: string }>;
};

/**
 * Reusable rich-text editor (ticket descriptions, comments): StarterKit with
 * markdown shortcuts, links, checklists, @people and #ticket mentions, and a
 * floating toolbar on selection. Value is Tiptap JSON.
 */
export function RichTextEditor({
  value,
  onChange,
  ariaLabel,
  onBlur,
  onSubmit,
  placeholder = "Write something… Use @ to mention people and # to link tickets",
  readOnly = false,
  autoFocus = false,
  className,
  contentClassName,
  editorRef,
  onItemMentionClick,
  onUploadImage,
}: RichTextEditorProps) {
  const { data: people } = usePeople();
  const changeRef = useRef(onChange);
  const baselineRef = useRef<string | null>(null);
  const blurRef = useRef(onBlur);
  const uploadRef = useRef(onUploadImage);
  const editorInstance = useRef<Editor | null>(null);
  useEffect(() => {
    changeRef.current = onChange;
    blurRef.current = onBlur;
    uploadRef.current = onUploadImage;
  });

  /** Upload images one by one and put each where it was pasted or dropped. */
  const insertImages = useRef(async (files: File[], pos?: number) => {
    const upload = uploadRef.current;
    const images = files.filter((f) => f.type.startsWith("image/") && f.type !== "image/svg+xml");
    if (!upload || !images.length) return false;
    for (const file of images) {
      const t = toast.loading(`Uploading ${file.name || "image"}…`);
      try {
        const up = await upload(file);
        const ed = editorInstance.current;
        if (!ed || ed.isDestroyed) break;
        const node = { type: "image", attrs: { src: up.src, alt: file.name || null, fileId: up.fileId ?? null } };
        if (typeof pos === "number") ed.chain().focus().insertContentAt(pos, node).run();
        else ed.chain().focus().insertContent(node).run();
        toast.success("Image added", { id: t });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Couldn't upload the image", { id: t });
      }
    }
    return true;
  }).current;
  useEffect(() => {
    if (people?.length) mentionPeople = people;
  }, [people]);

  // Built once per editor; placeholder/readOnly changes after mount are rare.
  const [extensions] = useState(() => buildExtensions({ placeholder, readOnly }));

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
        const files = Array.from(event.clipboardData?.files ?? []);
        if (!files.some((f) => f.type.startsWith("image/"))) return false;
        void insertImages(files);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved || !uploadRef.current) return false;
        const files = Array.from(event.dataTransfer?.files ?? []);
        if (!files.some((f) => f.type.startsWith("image/"))) return false;
        event.preventDefault();
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        void insertImages(files, pos);
        return true;
      },
    },
    // Tiptap normalises loaded content and can fire an update without a real edit;
    // only report changes that differ from the last known document.
    onCreate: ({ editor }) => {
      baselineRef.current = JSON.stringify(editor.getJSON());
    },
    onUpdate: ({ editor }) => {
      const json = editor.getJSON();
      const s = JSON.stringify(json);
      if (s === baselineRef.current) return;
      baselineRef.current = s;
      // Changes made while nobody is typing here (content loading, normalising) are not edits.
      if (!editor.isFocused) return;
      changeRef.current?.(json, editor);
    },
    onBlur: ({ editor }) => blurRef.current?.(editor.getJSON(), editor),
  });

  // Expose the instance (e.g. to clear a comment box after sending).
  useImperativeHandle<Editor | null, Editor | null>(editorRef, () => editor, [editor]);
  useEffect(() => {
    editorInstance.current = editor;
  }, [editor]);

  useEffect(() => {
    editor?.setEditable(!readOnly);
  }, [editor, readOnly]);

  // Follow outside changes (another person saved) while not being edited here.
  useEffect(() => {
    if (!editor || editor.isFocused) return;
    const next = value ?? { type: "doc", content: [] };
    if (JSON.stringify(editor.getJSON()) !== JSON.stringify(next)) {
      editor.commands.setContent(next, { emitUpdate: false });
      baselineRef.current = JSON.stringify(editor.getJSON());
    }
  }, [editor, value]);

  return (
    <div
      className={cn(RICH_TEXT_CLASS, "relative", className)}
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
      {editor && !readOnly ? <Toolbar editor={editor} /> : null}
      <EditorContent editor={editor} className="min-h-[inherit]" />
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
    if (n.type && ["mention", "image", "horizontalRule", "taskItem"].includes(n.type)) return false;
    return (n.content ?? []).every(walk);
  };
  return walk(doc);
}

function ToolBtn({ active, onClick, label, children }: { active?: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [&_svg]:size-3.5",
        active && "bg-accent text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const [linkMode, setLinkMode] = useState(false);
  const [url, setUrl] = useState("");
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
  const applyLink = () => {
    const v = url.trim();
    if (!v) editor.chain().focus().extendMarkRange("link").unsetLink().run();
    else editor.chain().focus().extendMarkRange("link").setLink({ href: /^(https?:|mailto:)/i.test(v) ? v : `https://${v}` }).run();
    setLinkMode(false);
  };
  return (
    <BubbleMenu
      editor={editor}
      options={{ placement: "top", offset: 8 }}
      shouldShow={({ editor: e, from, to }) => e.isEditable && from !== to && !e.isActive("codeBlock")}
      className="z-50 flex items-center gap-0.5 rounded-lg border bg-popover p-1 shadow-lg"
    >
      {linkMode ? (
        <div className="flex items-center gap-1">
          <input
            autoFocus
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyLink();
              } else if (e.key === "Escape") setLinkMode(false);
            }}
            placeholder="Paste a link"
            className="h-7 w-52 rounded-md bg-transparent px-2 text-sm outline-none placeholder:text-muted-foreground"
          />
          <ToolBtn label="Apply link" onClick={applyLink}>
            <Check />
          </ToolBtn>
          <ToolBtn label="Cancel" onClick={() => setLinkMode(false)}>
            <X />
          </ToolBtn>
        </div>
      ) : (
        <>
          <ToolBtn label="Bold" active={s.bold} onClick={() => editor.chain().focus().toggleBold().run()}>
            <Bold />
          </ToolBtn>
          <ToolBtn label="Italic" active={s.italic} onClick={() => editor.chain().focus().toggleItalic().run()}>
            <Italic />
          </ToolBtn>
          <ToolBtn label="Strikethrough" active={s.strike} onClick={() => editor.chain().focus().toggleStrike().run()}>
            <Strikethrough />
          </ToolBtn>
          <ToolBtn label="Inline code" active={s.code} onClick={() => editor.chain().focus().toggleCode().run()}>
            <Code />
          </ToolBtn>
          <ToolBtn
            label="Link"
            active={s.link}
            onClick={() => {
              setUrl((editor.getAttributes("link").href as string | undefined) ?? "");
              setLinkMode(true);
            }}
          >
            <Link2 />
          </ToolBtn>
          <span className="mx-0.5 h-4 w-px bg-border" />
          <ToolBtn label="Heading" active={s.h2} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>
            <Heading2 />
          </ToolBtn>
          <ToolBtn label="Subheading" active={s.h3} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}>
            <Heading3 />
          </ToolBtn>
          <ToolBtn label="Bulleted list" active={s.bullet} onClick={() => editor.chain().focus().toggleBulletList().run()}>
            <List />
          </ToolBtn>
          <ToolBtn label="Numbered list" active={s.ordered} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
            <ListOrdered />
          </ToolBtn>
          <ToolBtn label="Checklist" active={s.task} onClick={() => editor.chain().focus().toggleTaskList().run()}>
            <ListChecks />
          </ToolBtn>
          <ToolBtn label="Quote" active={s.quote} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
            <Quote />
          </ToolBtn>
        </>
      )}
    </BubbleMenu>
  );
}

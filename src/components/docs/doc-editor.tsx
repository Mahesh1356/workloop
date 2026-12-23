"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import Placeholder from "@tiptap/extension-placeholder";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import { PluginKey } from "@tiptap/pm/state";
import type { SuggestionOptions } from "@tiptap/suggestion";
import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import { toast } from "sonner";
import {
  Bold,
  Check,
  Code,
  Columns3,
  Heading1,
  Heading2,
  Italic,
  Link2,
  List,
  ListChecks,
  Quote,
  Rows3,
  Strikethrough,
  Trash2,
  X,
} from "lucide-react";
import { get } from "@/lib/client/api";
import { usePeople } from "@/lib/client/hooks";
import { uploadFile } from "@/lib/client/upload";
import type { PersonLite } from "@/lib/client/types";
import { MentionList, type MentionItem } from "@/components/editor/mention-list";
import { useItemSheet } from "@/components/items/item-sheet";
import { cn } from "@/lib/utils";
import { docSchemaExtensions, YDOC_FIELD } from "./doc-schema";
import { DOC_CLASS } from "./doc-styles";
import { BlockHandle } from "./block-handle";
import { PICK_IMAGE_EVENT, pickDocImage } from "./doc-help";
import "./doc-editor.css";
import { popupRender, SlashCommand, slashItems, type ListHandle } from "./slash-menu";
import type { LiveUser } from "./use-live-doc";

export { DOC_CLASS } from "./doc-styles";

type SearchHit = { type: string; id: string; key: string | null; title: string };

/** People for @mentions (refreshed from usePeople). */
let mentionPeople: PersonLite[] = [];

const MentionPopup = (props: { items: MentionItem[]; command: (i: MentionItem) => void; char: string } & React.RefAttributes<ListHandle>) => <MentionList {...props} />;

function mentionSuggestions(): Omit<SuggestionOptions<MentionItem>, "editor">[] {
  return [
    {
      char: "@",
      pluginKey: new PluginKey("wl-doc-mention-user"),
      items: ({ query }) => {
        const q = query.toLowerCase();
        return mentionPeople
          .filter((p) => !q || p.display_name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q))
          .slice(0, 8)
          .map((p) => ({ id: p.user_id, label: p.display_name, kind: "user" as const, detail: p.email, avatar_path: p.avatar_path }));
      },
      render: popupRender(MentionPopup, { char: "@" }),
    },
    {
      char: "#",
      pluginKey: new PluginKey("wl-doc-mention-item"),
      items: async ({ query }) => {
        if (!query.trim()) return [];
        try {
          const r = await get<{ results: SearchHit[] }>(`/search?q=${encodeURIComponent(query)}&limit=8`);
          return r.results.filter((h) => h.type === "work_item" && h.key).map((h) => ({ id: h.id, label: h.key!, kind: "item" as const, detail: h.title }));
        } catch {
          return [];
        }
      },
      render: popupRender(MentionPopup, { char: "#" }),
    },
  ];
}

export type DocEditorProps = {
  docId: string;
  ydoc: Y.Doc;
  awareness: Awareness;
  user: LiveUser | null;
  editable: boolean;
  onEditor?: (e: Editor | null) => void;
  className?: string;
};

/** The full docs editor: collaborative Tiptap with slash menu, mentions, tables, images and a bubble toolbar. */
export function DocEditor({ docId, ydoc, awareness, user, editable, onEditor, className }: DocEditorProps) {
  const { data: people } = usePeople();
  const sheet = useItemSheet();
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (people?.length) mentionPeople = people;
  }, [people]);

  const editorRef = useRef<Editor | null>(null);
  /** Opens the link field in the format bubble (set by FormatBubble). */
  const openLinkRef = useRef<(() => void) | null>(null);

  const insertImages = useMemo(
    () => async (files: File[], pos?: number) => {
      const images = files.filter((f) => f.type.startsWith("image/") && f.type !== "image/svg+xml");
      if (!images.length) return false;
      for (const file of images) {
        const t = toast.loading(`Uploading ${file.name || "image"}…`);
        try {
          const up = await uploadFile(file, { docId });
          const ed = editorRef.current;
          if (!ed) break;
          const node = { type: "image", attrs: { src: up.url, alt: file.name || null, fileId: up.id } };
          if (typeof pos === "number") ed.chain().focus().insertContentAt(pos, node).run();
          else ed.chain().focus().insertContent(node).run();
          toast.success("Image added", { id: t });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Upload failed";
          toast.error(/not available/i.test(msg) ? "Image uploads aren't available yet on this server" : msg, { id: t });
        }
      }
      return true;
    },
    [docId],
  );

  const [extensions] = useState(() => [
    ...docSchemaExtensions({ collaborative: true, suggestions: mentionSuggestions() }),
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
    CollaborationCaret.configure({ provider: { awareness }, user: user ? { name: user.name, color: user.color } : { name: "Someone", color: "#64748b" } }),
    SlashCommand(() => slashItems(() => pickDocImage(docId))),
  ]);

  const editor = useEditor({
    extensions,
    editable,
    immediatelyRender: false,
    editorProps: {
      attributes: { class: "min-h-[50vh] pb-32 outline-none", spellcheck: "true", "aria-label": "Page content" },
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []);
        if (files.some((f) => f.type.startsWith("image/"))) {
          void insertImages(files);
          return true;
        }
        return false;
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false;
        const files = Array.from(event.dataTransfer?.files ?? []);
        if (!files.some((f) => f.type.startsWith("image/"))) return false;
        event.preventDefault();
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        void insertImages(files, pos);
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

  // "/image" in the slash menu asks for the file chooser.
  useEffect(() => {
    const onPick = (e: Event) => {
      if ((e as CustomEvent).detail === docId) fileInput.current?.click();
    };
    window.addEventListener(PICK_IMAGE_EVENT, onPick);
    return () => window.removeEventListener(PICK_IMAGE_EVENT, onPick);
  }, [docId]);

  useEffect(() => {
    if (editor && user && !editor.isDestroyed) editor.commands.updateUser({ name: user.name, color: user.color });
  }, [editor, user]);

  return (
    <div
      className={cn(DOC_CLASS, "relative", className)}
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
      {editor && editable ? <FormatBubble editor={editor} openLinkRef={openLinkRef} /> : null}
      {editor && editable ? <BlockHandle editor={editor} /> : null}
      {editor && editable ? <TableBubble editor={editor} /> : null}
      <EditorContent editor={editor} />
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
    </div>
  );
}

function Btn({ active, onClick, label, shortcut, children }: { active?: boolean; onClick: () => void; label: string; shortcut?: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={shortcut ? `${label} (Ctrl/⌘ ${shortcut})` : label}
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

function FormatBubble({ editor, openLinkRef }: { editor: Editor; openLinkRef: React.RefObject<(() => void) | null> }) {
  const [linkMode, setLinkMode] = useState(false);
  const [url, setUrl] = useState("");
  useEffect(() => {
    openLinkRef.current = () => {
      setUrl((editor.getAttributes("link").href as string | undefined) ?? "");
      setLinkMode(true);
    };
    return () => {
      openLinkRef.current = null;
    };
  }, [editor, openLinkRef]);
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      link: e.isActive("link"),
      h1: e.isActive("heading", { level: 1 }),
      h2: e.isActive("heading", { level: 2 }),
      bullet: e.isActive("bulletList"),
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
      pluginKey="wlDocFormat"
      options={{ placement: "top", offset: 8 }}
      shouldShow={({ editor: e, from, to }) => e.isEditable && from !== to && !e.isActive("codeBlock") && !e.isActive("image")}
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
          <Btn label="Apply link" onClick={applyLink}><Check /></Btn>
          <Btn label="Cancel" onClick={() => setLinkMode(false)}><X /></Btn>
        </div>
      ) : (
        <>
          <Btn label="Bold" shortcut="B" active={s.bold} onClick={() => editor.chain().focus().toggleBold().run()}><Bold /></Btn>
          <Btn label="Italic" shortcut="I" active={s.italic} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic /></Btn>
          <Btn label="Strikethrough" shortcut="Shift S" active={s.strike} onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough /></Btn>
          <Btn label="Inline code" shortcut="E" active={s.code} onClick={() => editor.chain().focus().toggleCode().run()}><Code /></Btn>
          <Btn
            label="Link"
            shortcut="K"
            active={s.link}
            onClick={() => {
              setUrl((editor.getAttributes("link").href as string | undefined) ?? "");
              setLinkMode(true);
            }}
          >
            <Link2 />
          </Btn>
          <span className="mx-0.5 h-4 w-px bg-border" />
          <Btn label="Heading 1" active={s.h1} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}><Heading1 /></Btn>
          <Btn label="Heading 2" active={s.h2} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 /></Btn>
          <Btn label="Bulleted list" active={s.bullet} onClick={() => editor.chain().focus().toggleBulletList().run()}><List /></Btn>
          <Btn label="Checklist" active={s.task} onClick={() => editor.chain().focus().toggleTaskList().run()}><ListChecks /></Btn>
          <Btn label="Quote" active={s.quote} onClick={() => editor.chain().focus().toggleBlockquote().run()}><Quote /></Btn>
        </>
      )}
    </BubbleMenu>
  );
}

function TableBubble({ editor }: { editor: Editor }) {
  return (
    <BubbleMenu
      editor={editor}
      pluginKey="wlDocTable"
      options={{ placement: "top-start", offset: 8 }}
      shouldShow={({ editor: e, from, to }) => e.isEditable && from === to && e.isActive("table")}
      className="z-40 flex items-center gap-0.5 rounded-lg border bg-popover p-1 text-xs shadow-lg"
    >
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().addRowAfter().run()} className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-muted-foreground hover:bg-accent hover:text-foreground">
        <Rows3 className="size-3.5" /> Row
      </button>
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().addColumnAfter().run()} className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-muted-foreground hover:bg-accent hover:text-foreground">
        <Columns3 className="size-3.5" /> Column
      </button>
      <span className="mx-0.5 h-4 w-px bg-border" />
      <Btn label="Delete row" onClick={() => editor.chain().focus().deleteRow().run()}><Rows3 className="text-destructive" /></Btn>
      <Btn label="Delete column" onClick={() => editor.chain().focus().deleteColumn().run()}><Columns3 className="text-destructive" /></Btn>
      <Btn label="Delete table" onClick={() => editor.chain().focus().deleteTable().run()}><Trash2 className="text-destructive" /></Btn>
    </BubbleMenu>
  );
}

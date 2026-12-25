"use client";

import { useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  Bold,
  Check,
  Code,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  ImageIcon,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  Strikethrough,
  Table2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ToolButton, ToolDivider } from "./tool-button";

/** Adds, changes or removes the link on the selection; bare addresses get https://. */
export function applyLink(editor: Editor, url: string) {
  const v = url.trim();
  if (!v) editor.chain().focus().extendMarkRange("link").unsetLink().run();
  else editor.chain().focus().extendMarkRange("link").setLink({ href: /^(https?:|mailto:)/i.test(v) ? v : `https://${v}` }).run();
}

/** Inline "Paste a link" field used by the toolbars. */
export function LinkField({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const [url, setUrl] = useState(() => (editor.getAttributes("link").href as string | undefined) ?? "");
  const apply = () => {
    applyLink(editor, url);
    onDone();
  };
  return (
    <div className="flex items-center gap-1">
      <input
        autoFocus
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            apply();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onDone();
            editor.commands.focus();
          }
        }}
        placeholder="Paste a link"
        aria-label="Link address"
        className="h-7 w-52 min-w-0 rounded-md bg-transparent px-2 text-sm outline-none placeholder:text-muted-foreground"
      />
      <ToolButton label="Apply link" onClick={apply}>
        <Check />
      </ToolButton>
      <ToolButton
        label="Cancel"
        onClick={() => {
          onDone();
          editor.commands.focus();
        }}
      >
        <X />
      </ToolButton>
    </div>
  );
}

/**
 * Toolbar above a ticket or comment editor, like Jira's: text style, marks,
 * link, lists, quote, code, divider, table and (when uploads are possible) image.
 */
export function EditorToolbar({ editor, onPickImage, className }: { editor: Editor; onPickImage?: () => void; className?: string }) {
  const [linkMode, setLinkMode] = useState(false);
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
      h3: e.isActive("heading", { level: 3 }),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      task: e.isActive("taskList"),
      quote: e.isActive("blockquote"),
      codeBlock: e.isActive("codeBlock"),
      table: e.isActive("table"),
    }),
  });
  const run = (fn: (c: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>) => fn(editor.chain().focus()).run();
  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className={cn("flex min-h-9 items-center gap-0.5 overflow-x-auto border-b px-1 py-1 [scrollbar-width:none]", className)}
    >
      {linkMode ? (
        <LinkField editor={editor} onDone={() => setLinkMode(false)} />
      ) : (
        <>
          <ToolButton label="Heading 1" active={s.h1} onClick={() => run((c) => c.toggleHeading({ level: 1 }))}>
            <Heading1 />
          </ToolButton>
          <ToolButton label="Heading 2" active={s.h2} onClick={() => run((c) => c.toggleHeading({ level: 2 }))}>
            <Heading2 />
          </ToolButton>
          <ToolButton label="Heading 3" active={s.h3} onClick={() => run((c) => c.toggleHeading({ level: 3 }))}>
            <Heading3 />
          </ToolButton>
          <ToolDivider />
          <ToolButton label="Bold" shortcut="B" active={s.bold} disabled={s.codeBlock} onClick={() => run((c) => c.toggleBold())}>
            <Bold />
          </ToolButton>
          <ToolButton label="Italic" shortcut="I" active={s.italic} disabled={s.codeBlock} onClick={() => run((c) => c.toggleItalic())}>
            <Italic />
          </ToolButton>
          <ToolButton label="Strikethrough" shortcut="Shift S" active={s.strike} disabled={s.codeBlock} onClick={() => run((c) => c.toggleStrike())}>
            <Strikethrough />
          </ToolButton>
          <ToolButton label="Inline code" shortcut="E" active={s.code} disabled={s.codeBlock} onClick={() => run((c) => c.toggleCode())}>
            <Code />
          </ToolButton>
          <ToolButton label="Link" active={s.link} disabled={s.codeBlock} onClick={() => setLinkMode(true)}>
            <Link2 />
          </ToolButton>
          <ToolDivider />
          <ToolButton label="Bulleted list" active={s.bullet} onClick={() => run((c) => c.toggleBulletList())}>
            <List />
          </ToolButton>
          <ToolButton label="Numbered list" active={s.ordered} onClick={() => run((c) => c.toggleOrderedList())}>
            <ListOrdered />
          </ToolButton>
          <ToolButton label="Checklist" active={s.task} onClick={() => run((c) => c.toggleTaskList())}>
            <ListChecks />
          </ToolButton>
          <ToolDivider />
          <ToolButton label="Quote" active={s.quote} onClick={() => run((c) => c.toggleBlockquote())}>
            <Quote />
          </ToolButton>
          <ToolButton label="Code block" active={s.codeBlock} onClick={() => run((c) => c.toggleCodeBlock())}>
            <Code2 />
          </ToolButton>
          <ToolButton label="Divider" onClick={() => run((c) => c.setHorizontalRule())}>
            <Minus />
          </ToolButton>
          <ToolButton label="Table" active={s.table} disabled={s.table} onClick={() => run((c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }))}>
            <Table2 />
          </ToolButton>
          {onPickImage ? (
            <ToolButton label="Image" onClick={onPickImage}>
              <ImageIcon />
            </ToolButton>
          ) : null}
        </>
      )}
    </div>
  );
}

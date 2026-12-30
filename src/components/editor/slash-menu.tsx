"use client";

import { forwardRef, useEffect, useImperativeHandle, useState, type ReactNode } from "react";
import { Extension, type Editor, type Range } from "@tiptap/core";
import { ReactRenderer } from "@tiptap/react";
import { PluginKey } from "@tiptap/pm/state";
import Suggestion, { type SuggestionOptions, type SuggestionProps } from "@tiptap/suggestion";
import {
  Code2,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  ImageIcon,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Table2,
  Ticket,
  AtSign,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { MARKDOWN_FILE_NODE } from "@/lib/shared/markdown-file";

export type SlashItem = {
  id: string;
  title: string;
  hint: string;
  icon: ReactNode;
  keywords: string;
  /** Markdown-style shortcut that makes the same block while typing (shown on the right). */
  shortcut?: string;
  run: (editor: Editor, range: Range) => void;
};

/** Blocks offered by "/". `pickImage` opens the file chooser (handled by the editor). */
export function slashItems(pickImage: () => void, markdownFileUpload = false): SlashItem[] {
  return [
    { id: "p", title: "Text", hint: "Plain paragraph", icon: <Pilcrow />, keywords: "paragraph text body", run: (e, r) => e.chain().focus().deleteRange(r).setParagraph().run() },
    { id: "h1", shortcut: "#", title: "Heading 1", hint: "Big section title", icon: <Heading1 />, keywords: "h1 title heading", run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 1 }).run() },
    { id: "h2", shortcut: "##", title: "Heading 2", hint: "Medium section title", icon: <Heading2 />, keywords: "h2 subtitle heading", run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 2 }).run() },
    { id: "h3", shortcut: "###", title: "Heading 3", hint: "Small section title", icon: <Heading3 />, keywords: "h3 heading", run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 3 }).run() },
    { id: "ul", shortcut: "-", title: "Bulleted list", hint: "Simple list", icon: <List />, keywords: "bullet unordered list ul", run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run() },
    { id: "ol", shortcut: "1.", title: "Numbered list", hint: "List with numbers", icon: <ListOrdered />, keywords: "numbered ordered list ol", run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run() },
    { id: "todo", shortcut: "[]", title: "Checklist", hint: "Track tasks", icon: <ListChecks />, keywords: "todo task checkbox checklist", run: (e, r) => e.chain().focus().deleteRange(r).toggleTaskList().run() },
    { id: "quote", shortcut: ">", title: "Quote", hint: "Call out a quote", icon: <Quote />, keywords: "quote blockquote callout", run: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().run() },
    { id: "code", shortcut: "```", title: "Code block", hint: "Monospace code", icon: <Code2 />, keywords: "code snippet pre", run: (e, r) => e.chain().focus().deleteRange(r).toggleCodeBlock().run() },
    {
      id: "markdown-file",
      title: "Markdown",
      hint: markdownFileUpload ? "Write, paste or upload Markdown" : "Write or paste Markdown",
      icon: <FileText />,
      keywords: markdownFileUpload ? "md markdown file viewer upload" : "md markdown",
      run: (e, r) => e.chain().focus().insertContentAt(r, { type: MARKDOWN_FILE_NODE, content: [{ type: "paragraph" }] }).run(),
    },
    { id: "table", title: "Table", hint: "3 × 3 table", icon: <Table2 />, keywords: "table grid", run: (e, r) => e.chain().focus().deleteRange(r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    { id: "image", title: "Image", hint: "Upload a picture", icon: <ImageIcon />, keywords: "image picture photo upload", run: (e, r) => { e.chain().focus().deleteRange(r).run(); pickImage(); } },
    { id: "hr", shortcut: "---", title: "Divider", hint: "Horizontal line", icon: <Minus />, keywords: "divider hr line separator", run: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run() },
    { id: "mention", shortcut: "@", title: "Mention someone", hint: "Notify a teammate", icon: <AtSign />, keywords: "mention person user notify", run: (e, r) => e.chain().focus().deleteRange(r).insertContent("@").run() },
    { id: "ticket", shortcut: "#KEY", title: "Link a ticket", hint: "Reference with #", icon: <Ticket />, keywords: "ticket issue item link", run: (e, r) => e.chain().focus().deleteRange(r).insertContent("#").run() },
  ];
}

export function filterSlash(items: SlashItem[], query: string) {
  const q = query.toLowerCase().trim();
  if (!q) return items;
  return items.filter((i) => i.title.toLowerCase().includes(q) || i.keywords.includes(q));
}

export type ListHandle = { onKeyDown: (e: KeyboardEvent) => boolean };

export const SlashList = forwardRef<ListHandle, { items: SlashItem[]; command: (i: SlashItem) => void }>(function SlashList({ items, command }, ref) {
  const [active, setActive] = useState(0);
  const [prev, setPrev] = useState(items);
  if (prev !== items) {
    setPrev(items);
    setActive(0);
  }
  useImperativeHandle(ref, () => ({
    onKeyDown: (e) => {
      if (!items.length) return false;
      if (e.key === "ArrowDown") {
        setActive((a) => (a + 1) % items.length);
        return true;
      }
      if (e.key === "ArrowUp") {
        setActive((a) => (a - 1 + items.length) % items.length);
        return true;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        const it = items[active];
        if (it) command(it);
        return true;
      }
      return false;
    },
  }));
  useEffect(() => {
    document.getElementById(`wl-slash-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <div className="w-72 overflow-hidden rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg" role="listbox" aria-label="Insert a block">
      <div className="flex items-center justify-between px-2 pt-1 pb-1.5 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
        <span>Blocks</span>
        <span className="normal-case tracking-normal opacity-80">↑↓ to pick · ↵ to insert</span>
      </div>
      <div className="max-h-72 overflow-y-auto">
        {items.length === 0 ? (
          <div className="px-2 py-3 text-center text-sm text-muted-foreground">
            No matching blocks
            <div className="mt-0.5 text-xs opacity-80">Press Esc to keep typing</div>
          </div>
        ) : (
          items.map((it, i) => (
            <button
              key={it.id}
              id={`wl-slash-${i}`}
              type="button"
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                command(it);
              }}
              className={cn("flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left", i === active ? "bg-accent text-accent-foreground" : "hover:bg-accent/60")}
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border bg-background text-muted-foreground [&_svg]:size-4">{it.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{it.title}</span>
                <span className="block truncate text-xs text-muted-foreground">{it.hint}</span>
              </span>
              {it.shortcut ? (
                <kbd className="ml-auto shrink-0 rounded border bg-muted/50 px-1.5 py-px font-mono text-2xs text-muted-foreground">{it.shortcut}</kbd>
              ) : null}
            </button>
          ))
        )}
      </div>
    </div>
  );
});

/**
 * Floating popup for a suggestion list (slash menu, mentions). Positioned
 * fixed next to the caret; flips above when there's no room below. Inside a
 * dialog or side sheet it mounts within it, so it stays clickable and a click
 * on it doesn't count as a click outside.
 */
export function popupRender<I, P extends { items: I[]; command: (i: I) => void }>(
  Component: React.ComponentType<P & React.RefAttributes<ListHandle>>,
  extra: Omit<P, "items" | "command">,
) {
  return () => {
    let renderer: ReactRenderer<ListHandle, P> | null = null;
    let box: HTMLDivElement | null = null;
    const place = (rect?: DOMRect | null) => {
      if (!box || !rect) return;
      const h = box.offsetHeight || 300;
      const below = rect.bottom + 6 + h < window.innerHeight;
      // A transformed ancestor (a centred dialog) becomes the containing block for position: fixed.
      const host = box.parentElement;
      const origin = host && host !== document.body && getComputedStyle(host).transform !== "none" ? host.getBoundingClientRect() : { top: 0, left: 0 };
      box.style.top = `${(below ? rect.bottom + 6 : Math.max(8, rect.top - h - 6)) - origin.top}px`;
      box.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 296)) - origin.left}px`;
    };
    const cleanup = () => {
      renderer?.destroy();
      box?.remove();
      renderer = null;
      box = null;
    };
    const propsOf = (p: SuggestionProps<I>) => ({ ...extra, items: p.items, command: (i: I) => p.command(i) }) as unknown as P;
    return {
      onStart: (p: SuggestionProps<I>) => {
        renderer = new ReactRenderer(Component, { props: propsOf(p), editor: p.editor });
        box = document.createElement("div");
        box.style.position = "fixed";
        box.style.zIndex = "80";
        box.style.pointerEvents = "auto";
        box.appendChild(renderer.element);
        (p.editor.view.dom.closest("[role=dialog]") ?? document.body).appendChild(box);
        place(p.clientRect?.());
      },
      onUpdate: (p: SuggestionProps<I>) => {
        renderer?.updateProps(propsOf(p));
        place(p.clientRect?.());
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

/** "/" opens the block menu at the start of a line or after a space. */
export function SlashCommand(getItems: () => SlashItem[]) {
  return Extension.create({
    name: "wlSlash",
    addProseMirrorPlugins() {
      const opts: Omit<SuggestionOptions<SlashItem, SlashItem>, "editor"> = {
        char: "/",
        pluginKey: new PluginKey("wl-slash"),
        startOfLine: false,
        allowSpaces: false,
        allow: ({ state, range }) => {
          const $from = state.doc.resolve(range.from);
          return !$from.parent.type.spec.code;
        },
        items: ({ query }) => filterSlash(getItems(), query).slice(0, 20),
        command: ({ editor, range, props }) => props.run(editor, range),
        render: popupRender<SlashItem, { items: SlashItem[]; command: (i: SlashItem) => void }>(SlashList, {}),
      };
      return [Suggestion({ editor: this.editor, ...opts })];
    },
  });
}

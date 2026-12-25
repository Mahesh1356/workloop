"use client";

import { forwardRef, useEffect, useImperativeHandle, useState } from "react";
import { Extension } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import Suggestion from "@tiptap/suggestion";
import { popupRender, type ListHandle } from "@/components/editor/slash-menu";
import { cn } from "@/lib/utils";

export type EmojiHit = { name: string; emoji: string; code: string };

/** Shown before anything is typed after ":". */
const POPULAR = ["thumbsup", "white_check_mark", "tada", "rocket", "eyes", "fire", "warning", "bulb", "heart", "pray"];

type Row = EmojiHit & { codes: string[]; tags: string[] };

let data: Promise<Row[]> | null = null;

/** The emoji list (about 600 KB) loads the first time someone types ":", not with the page. */
function loadEmojis() {
  data ??= import("@tiptap/extension-emoji").then(({ emojis }) =>
    emojis.flatMap((e): Row[] => (e.emoji && e.shortcodes[0] ? [{ name: e.name, emoji: e.emoji, code: e.shortcodes[0], codes: e.shortcodes, tags: e.tags }] : [])),
  );
  return data;
}

export async function findEmojis(query: string, limit = 8): Promise<EmojiHit[]> {
  const all = await loadEmojis();
  const q = query.toLowerCase();
  if (!q) return POPULAR.map((c) => all.find((e) => e.codes.includes(c))).filter((e): e is Row => !!e);
  const starts = all.filter((e) => e.codes.some((c) => c.startsWith(q)));
  const has = all.filter((e) => !e.codes.some((c) => c.startsWith(q)) && (e.codes.some((c) => c.includes(q)) || e.tags.some((t) => t.startsWith(q))));
  return [...starts, ...has].slice(0, limit);
}

const EmojiList = forwardRef<ListHandle, { items: EmojiHit[]; command: (e: EmojiHit) => void }>(function EmojiList({ items, command }, ref) {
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
    document.getElementById(`wl-emoji-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active]);
  if (!items.length) return null;
  return (
    <div className="w-60 overflow-hidden rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg" role="listbox" aria-label="Emoji">
      {items.map((it, i) => (
        <button
          key={it.name}
          id={`wl-emoji-${i}`}
          type="button"
          role="option"
          aria-selected={i === active}
          onMouseEnter={() => setActive(i)}
          onMouseDown={(e) => {
            e.preventDefault();
            command(it);
          }}
          className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm", i === active ? "bg-accent text-accent-foreground" : "hover:bg-accent/60")}
        >
          <span className="w-5 text-center text-base leading-none">{it.emoji}</span>
          <span className="truncate text-muted-foreground">:{it.code}:</span>
        </button>
      ))}
    </div>
  );
});

/**
 * ":" then a name (":rock") suggests emoji. The character itself goes into
 * the text, so it reads the same in search, the AI connection and the phone app.
 */
export const EmojiSuggest = Extension.create({
  name: "wlEmoji",
  addProseMirrorPlugins() {
    return [
      Suggestion<EmojiHit, EmojiHit>({
        editor: this.editor,
        char: ":",
        pluginKey: new PluginKey("wl-emoji"),
        allowSpaces: false,
        allow: ({ state, range }) => !state.doc.resolve(range.from).parent.type.spec.code,
        items: ({ query }) => findEmojis(query),
        command: ({ editor, range, props }) => editor.chain().focus().deleteRange(range).insertContent(props.emoji).run(),
        render: popupRender<EmojiHit, { items: EmojiHit[]; command: (e: EmojiHit) => void }>(EmojiList, {}),
      }),
    ];
  },
});

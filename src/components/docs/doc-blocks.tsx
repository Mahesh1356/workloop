"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { isValidYoutubeUrl } from "@tiptap/extension-youtube";
import { isValidTwitchUrl } from "@tiptap/extension-twitch";
import { ChevronRight, FileText, Music, Paperclip, Radical, SmilePlus, Sigma, SquarePlay, Tv } from "lucide-react";
import { slashItems, type SlashItem } from "@/components/editor/slash-menu";
import { cn } from "@/lib/utils";
import { MARKDOWN_FILE_NODE } from "@/lib/shared/markdown-file";

/**
 * A question the editor asks in a small box at the cursor (no popup window):
 * a formula, or the link of a video or audio file.
 */
export type DocAsk = {
  title: string;
  placeholder: string;
  initial?: string;
  /** Formulas get a monospace field and a live preview hint. */
  mono?: boolean;
  /** Return an error message to keep the box open, or nothing when done. */
  submit: (value: string) => string | void;
};

export type DocBlockHooks = {
  pickImage: () => void;
  pickFile: () => void;
  ask: (q: DocAsk) => void;
};

const https = (v: string) => /^https:\/\/\S+$/i.test(v.trim());

/** Everything the shared "/" menu offers, plus the blocks only pages have. */
export function docSlashItems({ pickImage, pickFile, ask }: DocBlockHooks): SlashItem[] {
  const base = slashItems(pickImage);
  const extra: SlashItem[] = [
    {
      id: "details",
      title: "Collapsible section",
      hint: "A title that opens to show more",
      icon: <ChevronRight />,
      keywords: "toggle details collapse accordion expand fold",
      run: (e, r) => e.chain().focus().deleteRange(r).setDetails().run(),
    },
    {
      id: "math-block",
      shortcut: "$$$x$$$",
      title: "Formula",
      hint: "Maths on its own line (LaTeX)",
      icon: <Sigma />,
      keywords: "math maths formula equation latex katex block",
      run: (e, r) => {
        e.chain().focus().deleteRange(r).run();
        ask({
          title: "Formula",
          placeholder: "E = mc^2",
          mono: true,
          submit: (latex) => {
            if (!latex.trim()) return "Type a formula";
            e.chain().focus().insertBlockMath({ latex: latex.trim() }).run();
          },
        });
      },
    },
    {
      id: "math-inline",
      shortcut: "$$x$$",
      title: "Inline formula",
      hint: "Maths inside a sentence (LaTeX)",
      icon: <Radical />,
      keywords: "math maths formula equation latex katex inline",
      run: (e, r) => {
        e.chain().focus().deleteRange(r).run();
        ask({
          title: "Inline formula",
          placeholder: "\\pi r^2",
          mono: true,
          submit: (latex) => {
            if (!latex.trim()) return "Type a formula";
            e.chain().focus().insertInlineMath({ latex: latex.trim() }).run();
          },
        });
      },
    },
    {
      id: "youtube",
      title: "YouTube video",
      hint: "Play a video in the page",
      icon: <SquarePlay />,
      keywords: "youtube video embed watch",
      run: (e, r) => {
        e.chain().focus().deleteRange(r).run();
        ask({
          title: "YouTube link",
          placeholder: "https://www.youtube.com/watch?v=…",
          submit: (url) => {
            if (!isValidYoutubeUrl(url.trim())) return "That isn't a YouTube link";
            e.chain().focus().setYoutubeVideo({ src: url.trim() }).run();
          },
        });
      },
    },
    {
      id: "twitch",
      title: "Twitch video",
      hint: "A channel, video or clip",
      icon: <Tv />,
      keywords: "twitch stream video clip embed",
      run: (e, r) => {
        e.chain().focus().deleteRange(r).run();
        ask({
          title: "Twitch link",
          placeholder: "https://www.twitch.tv/videos/…",
          submit: (url) => {
            if (!isValidTwitchUrl(url.trim())) return "That isn't a Twitch link";
            e.chain().focus().setTwitchVideo({ src: url.trim() }).run();
          },
        });
      },
    },
    {
      id: "audio",
      title: "Audio",
      hint: "Play a sound file from a link",
      icon: <Music />,
      keywords: "audio sound music podcast mp3 player",
      run: (e, r) => {
        e.chain().focus().deleteRange(r).run();
        ask({
          title: "Audio link",
          placeholder: "https://example.com/episode.mp3",
          submit: (url) => {
            if (!https(url)) return "Use a link that starts with https://";
            e.chain().focus().setAudio({ src: url.trim() }).run();
          },
        });
      },
    },
    {
      id: "markdown-file",
      title: "Markdown",
      hint: "Write, paste or upload Markdown",
      icon: <FileText />,
      keywords: "md markdown file viewer upload",
      run: (e, r) => e.chain().focus().insertContentAt(r, { type: MARKDOWN_FILE_NODE, content: [{ type: "paragraph" }] }).run(),
    },
    {
      id: "file",
      title: "File",
      hint: "Upload a file as a link",
      icon: <Paperclip />,
      keywords: "file attachment upload pdf document",
      run: (e, r) => {
        e.chain().focus().deleteRange(r).run();
        pickFile();
      },
    },
    {
      id: "emoji",
      shortcut: ":",
      title: "Emoji",
      hint: "Search by name",
      icon: <SmilePlus />,
      keywords: "emoji smiley icon",
      run: (e, r) => e.chain().focus().deleteRange(r).insertContent(":").run(),
    },
  ];
  // Pages' blocks go after the table and image entries, before divider and mentions.
  const at = base.findIndex((i) => i.id === "hr");
  return [...base.slice(0, at), ...extra, ...base.slice(at)];
}

/** Opens a formula for editing when it is clicked (wired through the schema's onMathClick). */
export function editMath(editor: Editor, ask: (q: DocAsk) => void, latex: string, pos: number, kind: "inline" | "block") {
  if (!editor.isEditable) return;
  ask({
    title: kind === "block" ? "Edit formula" : "Edit inline formula",
    placeholder: "LaTeX",
    initial: latex,
    mono: true,
    submit: (v) => {
      const next = v.trim();
      const chain = editor.chain().setNodeSelection(pos);
      if (!next) chain.deleteSelection().focus().run();
      else if (kind === "block") chain.updateBlockMath({ latex: next, pos }).focus().run();
      else chain.updateInlineMath({ latex: next, pos }).focus().run();
    },
  });
}

/** The small box at the cursor that answers a DocAsk. Enter saves, Esc or clicking away cancels. */
export function DocAskBox({ editor, ask, onClose }: { editor: Editor; ask: DocAsk; onClose: () => void }) {
  const [value, setValue] = useState(ask.initial ?? "");
  const [error, setError] = useState<string | null>(null);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  // The "/" entry asks Tiptap to focus the editor, and Tiptap does that a frame
  // later. Focus the box after that, or typing would go into the page.
  useEffect(() => {
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => input.current?.focus());
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, []);

  useLayoutEffect(() => {
    const place = () => {
      const c = editor.view.coordsAtPos(editor.state.selection.from);
      const h = box.current?.offsetHeight ?? 90;
      const below = c.bottom + 8 + h < window.innerHeight;
      setAt({ top: below ? c.bottom + 8 : Math.max(8, c.top - h - 8), left: Math.max(8, Math.min(c.left, window.innerWidth - 336)) });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [editor]);

  // Clicking away cancels. Start listening only after the press that opened the
  // box (a "/" menu entry) is over, or that same press would close it at once.
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) onClose();
    };
    const t = setTimeout(() => document.addEventListener("pointerdown", away), 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener("pointerdown", away);
    };
  }, [onClose]);

  const save = () => {
    const err = ask.submit(value);
    if (err) setError(err);
    else onClose();
  };

  return (
    <div
      ref={box}
      role="group"
      aria-label={ask.title}
      style={{ position: "fixed", top: at?.top ?? -9999, left: at?.left ?? -9999, zIndex: 80 }}
      className="w-80 rounded-lg border bg-popover p-2 text-popover-foreground shadow-lg"
    >
      <label className="mb-1 block px-0.5 text-xs font-medium text-muted-foreground" htmlFor="wl-doc-ask">{ask.title}</label>
      <input
        id="wl-doc-ask"
        ref={input}
        autoFocus
        value={value}
        placeholder={ask.placeholder}
        spellCheck={!ask.mono}
        onChange={(e) => {
          setValue(e.target.value);
          setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            save();
          } else if (e.key === "Escape") {
            e.preventDefault();
            onClose();
            editor.commands.focus();
          }
        }}
        aria-invalid={!!error}
        className={cn("h-8 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50", ask.mono && "font-mono", error && "border-destructive")}
      />
      <div className={cn("mt-1 px-0.5 text-xs", error ? "text-destructive" : "text-muted-foreground")}>{error ?? "Enter to save · Esc to cancel"}</div>
    </div>
  );
}

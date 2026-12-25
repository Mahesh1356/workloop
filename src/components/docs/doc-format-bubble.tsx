"use client";

import { useEffect, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Baseline,
  Bold,
  Check,
  Code,
  Heading1,
  Heading2,
  Italic,
  Languages,
  Link2,
  List,
  ListChecks,
  MoreHorizontal,
  Quote,
  Strikethrough,
  Subscript,
  Superscript,
  Underline,
  X,
} from "lucide-react";
import { ToolButton as Btn, ToolDivider } from "@/components/editor/tool-button";
import { cn } from "@/lib/utils";

/**
 * Text colours at a middle lightness and lower saturation, so they read on
 * both the light and the dark theme and don't shout next to the grey UI.
 */
export const TEXT_COLORS = [
  { name: "Grey", value: "#7c7c85" },
  { name: "Red", value: "#c94f4f" },
  { name: "Orange", value: "#c8742f" },
  { name: "Yellow", value: "#a8862a" },
  { name: "Green", value: "#3f8f5c" },
  { name: "Blue", value: "#4f7cc4" },
  { name: "Purple", value: "#8466c2" },
  { name: "Pink", value: "#bf5a8c" },
];

/** See-through highlights (about a quarter strength), so the text stays readable on both themes. */
export const HIGHLIGHTS = [
  { name: "Grey", value: "#8c8c9640" },
  { name: "Red", value: "#e0606040" },
  { name: "Orange", value: "#e8904040" },
  { name: "Yellow", value: "#e0b83a4d" },
  { name: "Green", value: "#4fae7240" },
  { name: "Blue", value: "#5b8fe040" },
  { name: "Purple", value: "#9b7be040" },
  { name: "Pink", value: "#e070a840" },
];

type Mode = "main" | "link" | "ruby" | "color" | "more";

/** The toolbar over selected text on a page. */
export function DocFormatBubble({ editor, openLinkRef }: { editor: Editor; openLinkRef: React.RefObject<(() => void) | null> }) {
  const [mode, setMode] = useState<Mode>("main");
  const [text, setText] = useState("");

  useEffect(() => {
    openLinkRef.current = () => {
      setText((editor.getAttributes("link").href as string | undefined) ?? "");
      setMode("link");
    };
    return () => {
      openLinkRef.current = null;
    };
  }, [editor, openLinkRef]);

  // A new selection starts on the main row again.
  useEffect(() => {
    const reset = () => setMode((m) => (m === "link" || m === "ruby" ? m : "main"));
    editor.on("selectionUpdate", reset);
    return () => {
      editor.off("selectionUpdate", reset);
    };
  }, [editor]);

  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      link: e.isActive("link"),
      h1: e.isActive("heading", { level: 1 }),
      h2: e.isActive("heading", { level: 2 }),
      bullet: e.isActive("bulletList"),
      task: e.isActive("taskList"),
      quote: e.isActive("blockquote"),
      sub: e.isActive("subscript"),
      sup: e.isActive("superscript"),
      ruby: e.isActive("rubyText"),
      color: (e.getAttributes("textStyle").color as string | undefined) ?? null,
      highlight: (e.getAttributes("highlight").color as string | undefined) ?? null,
      align: (["center", "right", "justify"] as const).find((a) => e.isActive({ textAlign: a })) ?? "left",
    }),
  });

  const chain = () => editor.chain().focus();

  const applyText = () => {
    const v = text.trim();
    if (mode === "link") {
      if (!v) chain().extendMarkRange("link").unsetLink().run();
      else chain().extendMarkRange("link").setLink({ href: /^(https?:|mailto:)/i.test(v) ? v : `https://${v}` }).run();
    } else if (mode === "ruby") {
      if (!v) chain().unsetRubyText().run();
      else chain().setRubyText({ rt: v }).run();
    }
    setMode("main");
  };

  return (
    <BubbleMenu
      editor={editor}
      pluginKey="wlDocFormat"
      options={{ placement: "top", offset: 8, onHide: () => setMode("main") }}
      shouldShow={({ editor: e, from, to }) => e.isEditable && from !== to && !e.isActive("codeBlock") && !e.isActive("image")}
      className="z-50 flex max-w-[calc(100vw-16px)] flex-wrap items-center gap-0.5 rounded-lg border bg-popover p-1 shadow-lg"
    >
      {mode === "link" || mode === "ruby" ? (
        <div className="flex items-center gap-1">
          <input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyText();
              } else if (e.key === "Escape") setMode("main");
            }}
            placeholder={mode === "link" ? "Paste a link" : "Reading shown above the text"}
            aria-label={mode === "link" ? "Link" : "Reading"}
            className="h-7 w-52 rounded-md bg-transparent px-2 text-sm outline-none placeholder:text-muted-foreground"
          />
          <Btn label={mode === "link" ? "Apply link" : "Apply reading"} onClick={applyText}><Check /></Btn>
          <Btn label="Cancel" onClick={() => setMode("main")}><X /></Btn>
        </div>
      ) : mode === "color" ? (
        <div className="flex flex-col gap-1 p-0.5" role="group" aria-label="Colours">
          <Btn label="Back" onClick={() => setMode("main")}><ArrowLeft /></Btn>
          <Swatches
            title="Text"
            colors={TEXT_COLORS}
            current={s.color}
            kind="text"
            onPick={(c) => (c ? chain().setColor(c).run() : chain().unsetColor().run())}
          />
          <Swatches
            title="Highlight"
            colors={HIGHLIGHTS}
            current={s.highlight}
            kind="highlight"
            onPick={(c) => (c ? chain().setHighlight({ color: c }).run() : chain().unsetHighlight().run())}
          />
        </div>
      ) : mode === "more" ? (
        <>
          <Btn label="Back" onClick={() => setMode("main")}><ArrowLeft /></Btn>
          <ToolDivider />
          <Btn label="Align left" active={s.align === "left"} onClick={() => chain().setTextAlign("left").run()}><AlignLeft /></Btn>
          <Btn label="Align centre" active={s.align === "center"} onClick={() => chain().setTextAlign("center").run()}><AlignCenter /></Btn>
          <Btn label="Align right" active={s.align === "right"} onClick={() => chain().setTextAlign("right").run()}><AlignRight /></Btn>
          <Btn label="Justify" active={s.align === "justify"} onClick={() => chain().setTextAlign("justify").run()}><AlignJustify /></Btn>
          <ToolDivider />
          <Btn label="Subscript" shortcut="," active={s.sub} onClick={() => chain().toggleSubscript().run()}><Subscript /></Btn>
          <Btn label="Superscript" shortcut="." active={s.sup} onClick={() => chain().toggleSuperscript().run()}><Superscript /></Btn>
          <Btn
            label="Reading above text (ruby)"
            active={s.ruby}
            onClick={() => {
              setText((editor.getAttributes("rubyText").rt as string | undefined) ?? "");
              setMode("ruby");
            }}
          >
            <Languages />
          </Btn>
        </>
      ) : (
        <>
          <Btn label="Bold" shortcut="B" active={s.bold} onClick={() => chain().toggleBold().run()}><Bold /></Btn>
          <Btn label="Italic" shortcut="I" active={s.italic} onClick={() => chain().toggleItalic().run()}><Italic /></Btn>
          <Btn label="Underline" shortcut="U" active={s.underline} onClick={() => chain().toggleUnderline().run()}><Underline /></Btn>
          <Btn label="Strikethrough" shortcut="Shift S" active={s.strike} onClick={() => chain().toggleStrike().run()}><Strikethrough /></Btn>
          <Btn label="Inline code" shortcut="E" active={s.code} onClick={() => chain().toggleCode().run()}><Code /></Btn>
          <Btn
            label="Link"
            shortcut="K"
            active={s.link}
            onClick={() => {
              setText((editor.getAttributes("link").href as string | undefined) ?? "");
              setMode("link");
            }}
          >
            <Link2 />
          </Btn>
          <Btn label="Colour and highlight" active={!!(s.color || s.highlight)} onClick={() => setMode("color")}>
            <Baseline style={s.color ? { color: s.color } : undefined} />
          </Btn>
          <ToolDivider />
          <Btn label="Heading 1" active={s.h1} onClick={() => chain().toggleHeading({ level: 1 }).run()}><Heading1 /></Btn>
          <Btn label="Heading 2" active={s.h2} onClick={() => chain().toggleHeading({ level: 2 }).run()}><Heading2 /></Btn>
          <Btn label="Bulleted list" active={s.bullet} onClick={() => chain().toggleBulletList().run()}><List /></Btn>
          <Btn label="Checklist" active={s.task} onClick={() => chain().toggleTaskList().run()}><ListChecks /></Btn>
          <Btn label="Quote" active={s.quote} onClick={() => chain().toggleBlockquote().run()}><Quote /></Btn>
          <Btn label="More: alignment, sub and superscript" active={s.align !== "left" || s.sub || s.sup || s.ruby} onClick={() => setMode("more")}><MoreHorizontal /></Btn>
        </>
      )}
    </BubbleMenu>
  );
}

function Swatches({
  title,
  colors,
  current,
  kind,
  onPick,
}: {
  title: string;
  colors: { name: string; value: string }[];
  current: string | null;
  kind: "text" | "highlight";
  onPick: (value: string | null) => void;
}) {
  return (
    <div>
      <div className="px-1 pb-1 text-[11px] font-medium text-muted-foreground">{title}</div>
      <div className="flex items-center gap-1">
        <Swatch label={`No ${title.toLowerCase()} colour`} active={!current} onClick={() => onPick(null)}>
          <X className="size-3 text-muted-foreground" />
        </Swatch>
        {colors.map((c) => (
          <Swatch key={c.value} label={`${title}: ${c.name}`} active={current?.toLowerCase() === c.value} onClick={() => onPick(c.value)}>
            {kind === "text" ? (
              <span className="text-sm font-semibold" style={{ color: c.value }}>A</span>
            ) : (
              <span className="size-4 rounded-sm" style={{ background: c.value }} />
            )}
          </Swatch>
        ))}
      </div>
    </div>
  );
}

function Swatch({ label, active, onClick, children }: { label: string; active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn("inline-flex size-7 items-center justify-center rounded-md border border-transparent hover:bg-accent", active && "border-ring bg-accent")}
    >
      {children}
    </button>
  );
}

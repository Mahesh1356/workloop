"use client";

import { useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { Check, Trash2, X } from "lucide-react";
import { ToolButton, ToolDivider } from "./tool-button";
import { cn } from "@/lib/utils";

/**
 * Floating menu on a selected image: describe it for people who use a screen
 * reader (alt text), or delete it. Shared by ticket, comment and docs editors.
 */
export function ImageMenu({ editor, pluginKey = "wlImageMenu" }: { editor: Editor; pluginKey?: string }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const alt = useEditorState({
    editor,
    selector: ({ editor: e }) => (e.isActive("image") ? ((e.getAttributes("image").alt as string | null | undefined) ?? "") : ""),
  });

  const open = () => {
    setText(alt);
    setEditing(true);
  };
  const save = () => {
    const v = text.trim();
    editor.chain().focus().updateAttributes("image", { alt: v || null }).run();
    setEditing(false);
  };

  return (
    <BubbleMenu
      editor={editor}
      pluginKey={pluginKey}
      options={{ placement: "top", offset: 8, onHide: () => setEditing(false) }}
      shouldShow={({ editor: e }) => e.isEditable && e.isActive("image")}
      className="z-40 flex max-w-[calc(100vw-16px)] items-center gap-0.5 rounded-lg border bg-popover p-1 text-xs shadow-lg"
    >
      {editing ? (
        <div className="flex items-center gap-1">
          <input
            autoFocus
            value={text}
            maxLength={300}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                save();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setEditing(false);
                editor.commands.focus();
              }
            }}
            placeholder="Describe the image"
            aria-label="Alt text"
            className="h-7 w-64 max-w-[60vw] rounded-md bg-transparent px-2 text-sm outline-none placeholder:text-muted-foreground"
          />
          <ToolButton label="Save alt text" onClick={save}><Check /></ToolButton>
          <ToolButton label="Cancel" onClick={() => setEditing(false)}><X /></ToolButton>
        </div>
      ) : (
        <>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={open}
            title={alt ? `Alt text: ${alt}` : "Describe this image for people who use a screen reader"}
            className="inline-flex h-7 max-w-64 items-center gap-1.5 rounded-md px-2 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <span className="shrink-0 rounded border px-1 text-[10px] leading-4 font-semibold tracking-wide">ALT</span>
            <span className={cn("truncate", alt && "text-foreground")}>{alt || "Add alt text"}</span>
          </button>
          <ToolDivider />
          <ToolButton label="Delete image" onClick={() => editor.chain().focus().deleteSelection().run()}>
            <Trash2 className="text-destructive" />
          </ToolButton>
        </>
      )}
    </BubbleMenu>
  );
}

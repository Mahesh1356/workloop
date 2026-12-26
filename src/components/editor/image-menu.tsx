"use client";

import { useState } from "react";
import type { Editor } from "@tiptap/react";

/**
 * The strip joined to the bottom of an image while editing: the image's alt
 * text (what screen readers say), typed straight in. Saves on Enter or when
 * you leave the box; Escape puts the saved text back. Shared by ticket,
 * comment and docs editors.
 */
export function ImageAltBar({ editor, alt, setAlt }: { editor: Editor; alt: string; setAlt: (alt: string | null) => void }) {
  const [text, setText] = useState(alt);
  const [saved, setSaved] = useState(alt);
  // Someone else (or undo) changed it: show the new text.
  if (alt !== saved) {
    setSaved(alt);
    setText(alt);
  }

  const save = () => {
    const v = text.trim();
    if (v !== alt) setAlt(v || null);
  };

  return (
    <div contentEditable={false} data-testid="image-alt-bar" className="flex w-full rounded-b-md border border-t-0 bg-muted/40">
      <input
        value={text}
        maxLength={300}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            save();
            editor.commands.focus();
          } else if (e.key === "Escape") {
            e.preventDefault();
            setText(alt);
            editor.commands.focus();
          }
        }}
        placeholder="Alt text"
        aria-label="Alt text"
        title="Describe this image for people who use a screen reader"
        className="h-6 w-full min-w-0 bg-transparent px-2 text-center text-2xs text-foreground outline-none placeholder:text-muted-foreground"
      />
    </div>
  );
}

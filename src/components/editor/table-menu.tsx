"use client";

import type { Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { Columns3, Rows3, Trash2 } from "lucide-react";
import { ToolButton, ToolDivider } from "./tool-button";

function TextButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-3.5"
    >
      {children}
    </button>
  );
}

/** Floating menu while the cursor is in a table: add a row or column, delete a row, column or the table. */
export function TableMenu({ editor, pluginKey = "wlTableMenu" }: { editor: Editor; pluginKey?: string }) {
  return (
    <BubbleMenu
      editor={editor}
      pluginKey={pluginKey}
      options={{ placement: "top-start", offset: 8 }}
      shouldShow={({ editor: e, from, to }) => e.isEditable && from === to && e.isActive("table")}
      className="z-40 flex items-center gap-0.5 rounded-lg border bg-popover p-1 text-xs shadow-lg"
    >
      <TextButton onClick={() => editor.chain().focus().addRowAfter().run()}>
        <Rows3 /> Row
      </TextButton>
      <TextButton onClick={() => editor.chain().focus().addColumnAfter().run()}>
        <Columns3 /> Column
      </TextButton>
      <ToolDivider />
      <ToolButton label="Delete row" onClick={() => editor.chain().focus().deleteRow().run()}>
        <Rows3 className="text-destructive" />
      </ToolButton>
      <ToolButton label="Delete column" onClick={() => editor.chain().focus().deleteColumn().run()}>
        <Columns3 className="text-destructive" />
      </ToolButton>
      <ToolButton label="Delete table" onClick={() => editor.chain().focus().deleteTable().run()}>
        <Trash2 className="text-destructive" />
      </ToolButton>
    </BubbleMenu>
  );
}

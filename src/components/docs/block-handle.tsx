"use client";

import { useCallback, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import type { Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import DragHandle from "@tiptap/extension-drag-handle-react";
import { GripVertical, Plus } from "lucide-react";

type Hovered = { node: PMNode | null; pos: number };

const BTN =
  "inline-flex h-6 w-5.5 items-center justify-center rounded-[5px] text-muted-foreground/70 transition-colors hover:bg-accent hover:text-foreground [&_svg]:size-4";

function nodeKey(node: PMNode | null) {
  if (!node) return "";
  return node.type.name === "heading" ? `heading-${node.attrs.level as number}` : node.type.name;
}

/**
 * Notion-style handle at the start of the hovered block: "+" adds a line
 * below and opens the "/" menu, the grip drags the block (click selects it).
 * Mouse only: hidden on touch devices and small screens (see doc-editor.css),
 * out of the tab order, and the plugin hides it while typing.
 */
export function BlockHandle({ editor }: { editor: Editor }) {
  const hovered = useRef<Hovered>({ node: null, pos: -1 });
  const [kind, setKind] = useState("");

  const onNodeChange = useCallback(({ node, pos }: { node: PMNode | null; pos: number }) => {
    hovered.current = { node, pos };
    setKind(nodeKey(node));
  }, []);

  const addBelow = () => {
    const { node, pos } = hovered.current;
    if (!node || pos < 0) return;
    const chain = editor.chain().focus();
    if (node.type.name === "paragraph" && node.content.size === 0) {
      // Already an empty line: just open the menu there.
      chain.setTextSelection(pos + 1).insertContent("/").run();
      return;
    }
    const at = pos + node.nodeSize;
    chain.insertContentAt(at, { type: "paragraph" }).setTextSelection(at + 1).insertContent("/").run();
  };

  const selectBlock = () => {
    const { node, pos } = hovered.current;
    if (!node || pos < 0) return;
    const { state, view } = editor;
    if (pos > state.doc.content.size) return;
    view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, pos)));
    view.focus();
  };

  return (
    <DragHandle editor={editor} className="wl-block-handle" onNodeChange={onNodeChange}>
      <div className="flex items-center" data-node={kind}>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Add a block below"
          title="Add a block below"
          draggable={false}
          onMouseDown={(e) => e.preventDefault()}
          onClick={addBelow}
          className={BTN}
        >
          <Plus />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Drag to move, click to select"
          title="Drag to move · click to select"
          onClick={selectBlock}
          className={`${BTN} cursor-grab active:cursor-grabbing`}
        >
          <GripVertical />
        </button>
      </div>
    </DragHandle>
  );
}

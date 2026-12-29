// Pictures uploading into a page show where they'll go, with the app's
// loading shine and "Uploading…", while the person keeps writing.
//
// The preview is a decoration: it lives only in this browser and is never part
// of the page, so people editing at the same time never get a broken local
// address. When the upload finishes, the real image goes in at the spot the
// preview has moved to.
import { Extension, type Editor, type JSONContent } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import {
  absolutePositionToRelativePosition,
  relativePositionToAbsolutePosition,
  ySyncPluginKey,
} from "@tiptap/y-tiptap";
import type * as Y from "yjs";

type Meta = { add: { id: string; pos: number; src: string | null } } | { remove: string };

const key = new PluginKey<DecorationSet>("wl-doc-upload");

function previewDom(src: string | null) {
  const figure = document.createElement("span");
  figure.contentEditable = "false";
  const label = document.createElement("span");
  label.setAttribute("role", "status");
  if (!src) {
    figure.className = "wl-markdown-file-message";
    label.textContent = "Uploading Markdown…";
    figure.append(label);
    return figure;
  }
  figure.className = "wl-upload-preview";
  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  img.draggable = false;
  const shine = document.createElement("span");
  shine.className = "skeleton wl-upload-shine";
  shine.setAttribute("aria-hidden", "true");
  label.className = "wl-upload-label";
  label.textContent = "Uploading…";
  figure.append(img, shine, label);
  return figure;
}

export const UploadPlaceholder = Extension.create({
  name: "wlDocUpload",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, set) {
            let next = set.map(tr.mapping, tr.doc);
            const meta = tr.getMeta(key) as Meta | undefined;
            if (meta && "add" in meta) {
              const pos = Math.min(Math.max(meta.add.pos, 0), tr.doc.content.size);
              const deco = Decoration.widget(pos, () => previewDom(meta.add.src), { id: meta.add.id, side: -1 });
              next = next.add(tr.doc, [deco]);
            } else if (meta && "remove" in meta) {
              next = next.remove(next.find(undefined, undefined, (spec) => spec.id === meta.remove));
            }
            return next;
          },
        },
        props: {
          decorations: (state) => key.getState(state),
        },
      }),
    ];
  },
});

type YSync = { doc: Y.Doc; type: Y.XmlFragment; binding: { mapping: Map<unknown, unknown> } };

/**
 * When someone else edits the same paragraph, live editing rebuilds that
 * paragraph and the preview goes with it. A live-editing position survives
 * that, so each upload keeps one as a backup.
 */
const livePositions = new Map<string, Y.RelativePosition>();

function liveSync(state: EditorState): YSync | null {
  const y = ySyncPluginKey.getState(state) as YSync | undefined;
  return y?.doc && y.type && y.binding ? y : null;
}

/** Where the preview for `id` is now, after everything typed since; null if it's gone. */
function placeholderPos(state: EditorState, id: string): number | null {
  const found = key.getState(state)?.find(undefined, undefined, (spec) => spec.id === id);
  if (found?.length) return found[0]!.from;
  const rel = livePositions.get(id);
  const y = liveSync(state);
  if (!rel || !y) return null;
  const pos = relativePositionToAbsolutePosition(y.doc, y.type, rel, y.binding.mapping as never);
  return pos === null ? null : Math.min(Math.max(pos, 0), state.doc.content.size);
}

export function showUploadPreview(editor: Editor, id: string, src: string | null, pos?: number) {
  const at = typeof pos === "number" ? pos : editor.state.selection.from;
  const y = liveSync(editor.state);
  if (y) {
    try {
      livePositions.set(id, absolutePositionToRelativePosition(at, y.type, y.binding.mapping as never));
    } catch {
      // No backup; the preview's own position still works in almost every case.
    }
  }
  editor.view.dispatch(editor.state.tr.setMeta(key, { add: { id, pos: at, src } } satisfies Meta));
}

/**
 * Swaps the preview for the stored blocks, or just removes it (`node` null, a
 * failed upload). Leaves the cursor where the person is typing.
 */
export function finishUploadPreview(editor: Editor, id: string, node: JSONContent | JSONContent[] | null) {
  const pos = editor.isDestroyed ? null : placeholderPos(editor.state, id);
  livePositions.delete(id);
  if (editor.isDestroyed) return;
  const remove = () => editor.view.dispatch(editor.state.tr.setMeta(key, { remove: id } satisfies Meta));
  if (pos === null || !node) return remove();
  editor.chain().insertContentAt(pos, node, { updateSelection: false }).run();
  remove();
}

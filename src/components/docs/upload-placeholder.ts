// Pictures uploading into a page show where they'll go, with the app's
// loading shine and "Uploading…", while the person keeps writing.
//
// The preview is a decoration: it lives only in this browser and is never part
// of the page, so people editing at the same time never get a broken local
// address. When the upload finishes, the real image goes in at the spot the
// preview has moved to.
import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

type Meta = { add: { id: string; pos: number; src: string } } | { remove: string };

const key = new PluginKey<DecorationSet>("wl-doc-upload");

function previewDom(src: string) {
  const figure = document.createElement("span");
  figure.className = "wl-upload-preview";
  figure.contentEditable = "false";
  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  img.draggable = false;
  const shine = document.createElement("span");
  shine.className = "skeleton wl-upload-shine";
  shine.setAttribute("aria-hidden", "true");
  const label = document.createElement("span");
  label.className = "wl-upload-label";
  label.setAttribute("role", "status");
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

/** Where the preview for `id` is now, after everything typed since; null if it's gone. */
function placeholderPos(state: EditorState, id: string): number | null {
  const found = key.getState(state)?.find(undefined, undefined, (spec) => spec.id === id);
  return found?.length ? found[0]!.from : null;
}

export function showUploadPreview(editor: Editor, id: string, src: string, pos?: number) {
  const at = typeof pos === "number" ? pos : editor.state.selection.from;
  editor.view.dispatch(editor.state.tr.setMeta(key, { add: { id, pos: at, src } } satisfies Meta));
}

/**
 * Swaps the preview for the stored image, or just removes it (`node` null, a
 * failed upload). Leaves the cursor where the person is typing.
 */
export function finishUploadPreview(editor: Editor, id: string, node: Record<string, unknown> | null) {
  if (editor.isDestroyed) return;
  const pos = placeholderPos(editor.state, id);
  const remove = () => editor.view.dispatch(editor.state.tr.setMeta(key, { remove: id } satisfies Meta));
  if (pos === null || !node) return remove();
  editor.chain().insertContentAt(pos, node, { updateSelection: false }).run();
  remove();
}

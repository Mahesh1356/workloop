// Rich-text document structure shared by every Tiptap editor (ticket descriptions,
// comments, docs pages) and by the server (doc HTML, Yjs state). No React here.
import type { AnyExtension } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Image from "@tiptap/extension-image";
import { Table } from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableHeader from "@tiptap/extension-table-header";
import TableCell from "@tiptap/extension-table-cell";
import Mention, { type MentionOptions } from "@tiptap/extension-mention";

/** Mention node with a `kind` attribute: "user" (@person) or "item" (#ticket). */
export const WlMention = Mention.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      kind: {
        default: "user",
        parseHTML: (el: HTMLElement) => el.getAttribute("data-kind") ?? "user",
        renderHTML: (attrs: { kind?: string }) => ({ "data-kind": attrs.kind ?? "user" }),
      },
    };
  },
});

/** Image with the stored file's id, so it stays linked to its attachment (and public pages can serve it). */
export const WlImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      // Alt text people write for an image. Always written out, empty until then,
      // so screen readers don't read the file's address instead.
      alt: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("alt") || null,
        renderHTML: (attrs: { alt?: string | null }) => ({ alt: attrs.alt ?? "" }),
      },
      fileId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("data-file-id"),
        renderHTML: (attrs: { fileId?: string | null }) => (attrs.fileId ? { "data-file-id": attrs.fileId } : {}),
      },
    };
  },
});

export function mentionLabel(attrs: { kind?: string; label?: string | null; id?: string | null }) {
  return `${attrs.kind === "item" ? "" : "@"}${attrs.label ?? attrs.id ?? ""}`;
}

export type RichTextSchemaOpts = {
  readOnly?: boolean;
  /** Keep the editor's own undo history (off when Yjs keeps it, for live editing together). */
  undoRedo?: boolean;
  suggestions?: MentionOptions["suggestions"];
  /** The image block to use: WlImage, or an extension of it that draws differently (same stored format). */
  image?: typeof WlImage;
  /** Leave out the plain code block, for an editor that brings its own (same "codeBlock" node, e.g. with syntax colours). */
  codeBlock?: boolean;
};

/**
 * Extensions that define the document structure: headings, lists, checklists,
 * links, code, images, tables and mentions. Editors add behaviour on top
 * (placeholder, slash menu, collaboration).
 */
export function richTextExtensions({ readOnly = false, undoRedo = true, suggestions, image = WlImage, codeBlock = true }: RichTextSchemaOpts = {}): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      ...(undoRedo ? {} : { undoRedo: false as const }),
      ...(codeBlock ? {} : { codeBlock: false as const }),
      link: {
        openOnClick: readOnly,
        autolink: true,
        defaultProtocol: "https",
        HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
      },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    image.configure({ inline: false, allowBase64: false, HTMLAttributes: { loading: "lazy" } }),
    Table.configure({ resizable: false, HTMLAttributes: { class: "wl-table" } }),
    TableRow,
    TableHeader,
    TableCell,
    WlMention.configure({
      HTMLAttributes: { class: "wl-mention" },
      renderText: ({ node }) => mentionLabel(node.attrs),
      renderHTML: ({ node, options }) => [
        "span",
        { ...options.HTMLAttributes, "data-type": "mention", "data-id": node.attrs.id, "data-label": node.attrs.label, "data-kind": node.attrs.kind },
        mentionLabel(node.attrs),
      ],
      ...(suggestions ? { suggestions } : {}),
    }),
  ];
}

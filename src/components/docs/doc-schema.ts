// Document schema for docs pages, shared by the browser editor and the server
// (public page HTML, restore, building the first Yjs state). No React here.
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

/** Yjs fragment name used by @tiptap/extension-collaboration (its default). */
export const YDOC_FIELD = "default";

/** Mention node with a `kind` attribute: "user" (@person) or "item" (#ticket). Same as the ticket editor. */
export const DocMention = Mention.extend({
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

/** Image with an optional stored-file id, so the public page can serve it through its token. */
export const DocImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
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

type SchemaOpts = { readOnly?: boolean; collaborative?: boolean; suggestions?: MentionOptions["suggestions"] };

/**
 * Extensions that define the document structure. The editor adds behaviour
 * (suggestions, collaboration, placeholder) on top with `.configure()`.
 */
export function docSchemaExtensions({ readOnly = false, collaborative = false, suggestions }: SchemaOpts = {}): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      // Yjs keeps its own undo history when editing together.
      ...(collaborative ? { undoRedo: false as const } : {}),
      link: {
        openOnClick: readOnly,
        autolink: true,
        defaultProtocol: "https",
        HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
      },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    DocImage.configure({ inline: false, allowBase64: false, HTMLAttributes: { loading: "lazy" } }),
    Table.configure({ resizable: false, HTMLAttributes: { class: "wl-table" } }),
    TableRow,
    TableHeader,
    TableCell,
    DocMention.configure({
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

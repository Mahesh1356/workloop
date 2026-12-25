// Document schema for docs pages, shared by the browser editor and the server
// (public page HTML, restore, building the first Yjs state). No React here.
import type { AnyExtension } from "@tiptap/core";
import type { MentionOptions } from "@tiptap/extension-mention";
import { richTextExtensions } from "@/components/editor/schema";

/** Yjs fragment name used by @tiptap/extension-collaboration (its default). */
export const YDOC_FIELD = "default";

type SchemaOpts = { readOnly?: boolean; collaborative?: boolean; suggestions?: MentionOptions["suggestions"] };

/**
 * Docs pages use the same document structure as tickets and comments. When
 * editing together, Yjs keeps its own undo history.
 */
export function docSchemaExtensions({ readOnly = false, collaborative = false, suggestions }: SchemaOpts = {}): AnyExtension[] {
  return richTextExtensions({ readOnly, undoRedo: !collaborative, suggestions });
}

// Document schema for docs pages, shared by the browser editor and the server
// (public page HTML, restore, building the first Yjs state). No React here.
//
// Every place that reads or writes a docs page must use this same list, or the
// blocks it doesn't know are dropped when it saves (see tests/unit/doc-schema.test.ts).
import type { AnyExtension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { MentionOptions } from "@tiptap/extension-mention";
import { Color, TextStyle } from "@tiptap/extension-text-style";
import { Highlight } from "@tiptap/extension-highlight";
import { Subscript } from "@tiptap/extension-subscript";
import { Superscript } from "@tiptap/extension-superscript";
import { TextAlign } from "@tiptap/extension-text-align";
import { Typography } from "@tiptap/extension-typography";
import { RubyText } from "@tiptap/extension-ruby-text";
import { Details, DetailsContent, DetailsSummary } from "@tiptap/extension-details";
import { Mathematics } from "@tiptap/extension-mathematics";
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { Youtube } from "@tiptap/extension-youtube";
import { Twitch } from "@tiptap/extension-twitch";
import { Audio } from "@tiptap/extension-audio";
import { TableOfContents } from "@tiptap/extension-table-of-contents";
import { common, createLowlight } from "lowlight";
import { richTextExtensions, type WlImage } from "@/components/editor/schema";
import { MarkdownFile } from "./markdown-file";

/** Yjs fragment name used by @tiptap/extension-collaboration (its default). */
export const YDOC_FIELD = "default";

/** Syntax colours for code blocks: the common languages (about 35). */
export const lowlight = createLowlight(common);

type SchemaOpts = {
  readOnly?: boolean;
  collaborative?: boolean;
  suggestions?: MentionOptions["suggestions"];
  /** The site's host name: Twitch only plays inside pages it was told about. */
  embedHost?: string;
  /** The element the page scrolls in, so the outline knows which heading is in view. */
  scrollParent?: () => HTMLElement | Window;
  /** Called when someone clicks a formula, to edit it. */
  onMathClick?: (node: PMNode, pos: number, kind: "inline" | "block") => void;
  /** The image block to use in the browser editor (same stored format as WlImage). */
  image?: typeof WlImage;
  markdownFile?: typeof MarkdownFile;
};

/**
 * Docs pages: the ticket and comment structure, plus text styles (underline
 * comes with it), colours, alignment, collapsible sections, maths, code with
 * syntax colours, video and audio embeds and heading anchors for the table of
 * contents. When editing together, Yjs keeps its own undo history.
 */
export function docSchemaExtensions({ readOnly = false, collaborative = false, suggestions, embedHost = "localhost", scrollParent, onMathClick, image, markdownFile = MarkdownFile }: SchemaOpts = {}): AnyExtension[] {
  return [
    ...richTextExtensions({ readOnly, undoRedo: !collaborative, suggestions, codeBlock: false, image }),
    // Text styles
    TextStyle,
    Color,
    Highlight.configure({ multicolor: true }),
    Subscript,
    Superscript,
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    Typography,
    RubyText,
    // Blocks
    Details.configure({ persist: true, HTMLAttributes: { class: "wl-details" } }),
    DetailsSummary,
    DetailsContent,
    Mathematics.configure({
      katexOptions: { throwOnError: false },
      inlineOptions: { onClick: onMathClick ? (node, pos) => onMathClick(node, pos, "inline") : undefined },
      blockOptions: { onClick: onMathClick ? (node, pos) => onMathClick(node, pos, "block") : undefined },
    }),
    CodeBlockLowlight.configure({ lowlight, HTMLAttributes: { class: "wl-code" } }),
    Youtube.configure({ nocookie: true, modestBranding: true, width: 640, height: 360, HTMLAttributes: { class: "wl-embed" } }),
    Twitch.configure({ parent: embedHost, autoplay: false, width: 640, height: 360, HTMLAttributes: { class: "wl-embed" } }),
    Audio.configure({ controls: true, preload: "metadata", HTMLAttributes: { class: "wl-audio" } }),
    markdownFile,
    // An id on every heading, so the table of contents and links can jump to it.
    TableOfContents.configure({ anchorTypes: ["heading"], ...(scrollParent ? { scrollParent } : {}) }),
  ];
}

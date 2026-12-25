/** Helpers for Tiptap/ProseMirror JSON that run on both server and client. */
export type PMNode = {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: PMNode[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
};

const BLOCK = new Set(["paragraph", "heading", "listItem", "taskItem", "codeBlock", "blockquote", "tableCell", "tableHeader", "detailsSummary", "blockMath"]);

/** Plain text for search indexing (capped). */
export function toPlainText(doc: unknown, max = 100_000): string {
  const out: string[] = [];
  let len = 0;
  const walk = (n: PMNode | undefined) => {
    if (!n || len > max) return;
    if (n.type === "text" && typeof n.text === "string") {
      out.push(n.text);
      len += n.text.length;
    } else if (n.type === "mention" && n.attrs?.label) {
      out.push(`@${String(n.attrs.label)}`);
    } else if (n.type === "hardBreak") out.push("\n");
    else if ((n.type === "inlineMath" || n.type === "blockMath") && typeof n.attrs?.latex === "string") {
      // Formulas are searchable by their LaTeX.
      out.push(n.attrs.latex);
      len += n.attrs.latex.length;
    }
    if (Array.isArray(n.content)) n.content.forEach(walk);
    if (n.type && BLOCK.has(n.type)) out.push("\n");
  };
  walk(doc as PMNode);
  return out.join("").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
}

/** User ids mentioned in a document (mention nodes with attrs.id). */
export function mentionedUserIds(doc: unknown): string[] {
  const ids = new Set<string>();
  const walk = (n: PMNode | undefined) => {
    if (!n) return;
    if (n.type === "mention" && typeof n.attrs?.id === "string" && (n.attrs.kind ?? "user") === "user") ids.add(n.attrs.id);
    n.content?.forEach(walk);
  };
  walk(doc as PMNode);
  return [...ids];
}

/** Ticket keys referenced with # (mention nodes kind=item) */
export function mentionedItemIds(doc: unknown): string[] {
  const ids = new Set<string>();
  const walk = (n: PMNode | undefined) => {
    if (!n) return;
    if (n.type === "mention" && n.attrs?.kind === "item" && typeof n.attrs.id === "string") ids.add(n.attrs.id);
    n.content?.forEach(walk);
  };
  walk(doc as PMNode);
  return [...ids];
}

/** The address of every image in a document, in order. */
export function imageSources(doc: unknown): string[] {
  const out: string[] = [];
  const walk = (n: PMNode | undefined) => {
    if (!n) return;
    if (n.type === "image" && typeof n.attrs?.src === "string") out.push(n.attrs.src);
    n.content?.forEach(walk);
  };
  walk(doc as PMNode);
  return out;
}

/**
 * A copy of the document with each image's attributes replaced by what `fn`
 * returns, or the image taken out when it returns null. Everything else is copied unchanged.
 */
export function mapImages<T extends PMNode>(doc: T, fn: (attrs: Record<string, unknown>) => Record<string, unknown> | null): T {
  const walk = (n: PMNode): PMNode | null => {
    if (n.type === "image") {
      const attrs = fn(n.attrs ?? {});
      return attrs ? { ...n, attrs } : null;
    }
    if (!n.content) return n;
    return { ...n, content: n.content.map(walk).filter((c): c is PMNode => c !== null) };
  };
  return walk(doc) as T;
}

/**
 * A copy without images that only exist in this browser: local "blob:"
 * previews of images still uploading. Nobody else could ever load them.
 */
export function withoutLocalImages<T extends PMNode>(doc: T): T {
  return mapImages(doc, (a) => (String(a.src ?? "").startsWith("blob:") ? null : a));
}

export function isTiptapDoc(v: unknown): v is PMNode {
  return !!v && typeof v === "object" && (v as PMNode).type === "doc";
}

/** Reject oversized or malformed documents before they reach the database. */
export function assertDocSize(v: unknown, maxBytes = 900_000) {
  const s = JSON.stringify(v ?? null);
  if (s.length > maxBytes) throw new Error("Document is too large");
}

/** Helpers for Tiptap/ProseMirror JSON that run on both server and client. */
export type PMNode = {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: PMNode[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
};

const BLOCK = new Set(["paragraph", "heading", "listItem", "taskItem", "codeBlock", "blockquote", "tableCell", "tableHeader"]);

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

export function isTiptapDoc(v: unknown): v is PMNode {
  return !!v && typeof v === "object" && (v as PMNode).type === "doc";
}

/** Reject oversized or malformed documents before they reach the database. */
export function assertDocSize(v: unknown, maxBytes = 900_000) {
  const s = JSON.stringify(v ?? null);
  if (s.length > maxBytes) throw new Error("Document is too large");
}

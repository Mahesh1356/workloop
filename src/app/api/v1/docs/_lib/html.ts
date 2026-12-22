// Tiptap JSON -> HTML on the server with the same schema as the editor.
// @tiptap/html's server build needs happy-dom (a dev-only package and heavy
// on CPU), so we hand ProseMirror's DOMSerializer a tiny string-building DOM.
// The output always goes through cleanHtml (allowlist) afterwards.
import { DOMSerializer, Node as PMNode } from "@tiptap/pm/model";
import { toPlainText } from "@/lib/shared/tiptap";
import { docSchema } from "./yjs";

const VOID = new Set(["br", "hr", "img", "input", "col"]);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => esc(s).replace(/"/g, "&quot;");

class MiniText {
  readonly nodeType = 3;
  constructor(readonly text: string) {}
  html() {
    return esc(this.text);
  }
}
class MiniParent {
  children: (MiniEl | MiniText)[] = [];
  appendChild<T extends MiniEl | MiniText>(c: T): T {
    this.children.push(c);
    return c;
  }
  inner(): string {
    return this.children.map((c) => c.html()).join("");
  }
}
class MiniEl extends MiniParent {
  readonly nodeType = 1;
  attrs = new Map<string, string>();
  constructor(readonly tag: string) {
    super();
  }
  setAttribute(k: string, v: unknown) {
    this.attrs.set(k, String(v));
  }
  setAttributeNS(_ns: string, k: string, v: unknown) {
    this.setAttribute(k, v);
  }
  html(): string {
    const a = [...this.attrs].map(([k, v]) => ` ${k}="${escAttr(v)}"`).join("");
    return VOID.has(this.tag) ? `<${this.tag}${a}>` : `<${this.tag}${a}>${this.inner()}</${this.tag}>`;
  }
}
class MiniFragment extends MiniParent {
  readonly nodeType = 11;
}

const miniDocument = {
  createElement: (t: string) => new MiniEl(t.toLowerCase()),
  createElementNS: (_ns: string, t: string) => new MiniEl(t.toLowerCase()),
  createTextNode: (t: string) => new MiniText(t),
  createDocumentFragment: () => new MiniFragment(),
};

/** Unsanitized HTML of a Tiptap document. Falls back to plain paragraphs if the JSON doesn't fit the schema. */
export function docToHtml(content: unknown): string {
  if (!content || typeof content !== "object") return "";
  const schema = docSchema();
  try {
    const node = PMNode.fromJSON(schema, content);
    const frag = DOMSerializer.fromSchema(schema).serializeFragment(node.content, {
      document: miniDocument as unknown as Document,
    }) as unknown as MiniFragment;
    return frag.inner();
  } catch {
    return toPlainText(content)
      .split(/\n+/)
      .filter(Boolean)
      .map((l) => `<p>${esc(l)}</p>`)
      .join("");
  }
}

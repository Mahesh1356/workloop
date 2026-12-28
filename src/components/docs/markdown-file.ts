import { InputRule, Node } from "@tiptap/core";
import { isMarkdownLink } from "@/components/editor/markdown";
import { MARKDOWN_FILE_NODE, markdownFileUrl } from "@/lib/shared/markdown-file";

export const MarkdownFile = Node.create<{ docId?: string }>({
  name: MARKDOWN_FILE_NODE,
  group: "block",
  content: "block*",
  defining: true,
  addOptions() {
    return { docId: undefined };
  },
  addAttributes() {
    return {
      fileId: { default: null, parseHTML: (element) => element.getAttribute("data-markdown-file-id") },
      fileName: { default: null, parseHTML: (element) => element.getAttribute("data-markdown-file-name") },
      source: { default: null, parseHTML: (element) => element.querySelector("[data-markdown-preview]")?.getAttribute("data-markdown-source") ?? element.querySelector("code[data-markdown-input]")?.textContent ?? null },
      sourceLoaded: { default: false, parseHTML: (element) => element.getAttribute("data-markdown-loaded") === "true" },
      publicToken: { default: null, parseHTML: () => null },
    };
  },
  parseHTML() {
    return [{
      tag: 'div[data-type="markdownFile"]',
      contentElement: (element) => element.querySelector<HTMLElement>("div[data-markdown-input]") ?? element.ownerDocument.createElement("span"),
    }];
  },
  addInputRules() {
    return [new InputRule({
      find: /\[([^\[\]\n]+)\]\(([^()\s]+)\)$/,
      handler: ({ state, range, match }) => {
        const { $from } = state.selection;
        let depth = $from.depth;
        while (depth > 0 && $from.node(depth).type !== this.type) depth--;
        const link = state.schema.marks.link;
        const [, label, href] = match;
        if (!depth || !link || !label || !href || !isMarkdownLink(href)) return null;
        state.tr.replaceWith(range.from, range.to, state.schema.text(label, [link.create({ href })])).removeStoredMark(link);
      },
    })];
  },
  renderHTML({ node }) {
    const { fileId, fileName, publicToken, source, sourceLoaded } = node.attrs;
    const url = markdownFileUrl(fileId, typeof publicToken === "string" ? publicToken : undefined);
    const name = typeof fileName === "string" && fileName ? fileName : "Markdown";
    const attrs = {
      "data-type": MARKDOWN_FILE_NODE,
      ...(url ? { "data-markdown-file-id": fileId, "data-markdown-file-name": name } : {}),
      "data-markdown-loaded": sourceLoaded ? "true" : null,
      class: "wl-markdown-file",
    };
    const header = ["div", { class: "wl-markdown-file-header" }, url ? ["a", { href: `${url}?download=1` }, name] : name] as const;
    if (node.childCount || sourceLoaded) {
      return ["div", attrs, header, ["div", { class: "wl-markdown-editor", "data-markdown-input": "true" }, 0]];
    }
    return ["div", attrs, header, ["div", { "data-markdown-preview": "true", ...(typeof source === "string" ? { "data-markdown-source": source } : {}) }]];
  },
});

import { Marked } from "marked";
import { Extension, InputRule } from "@tiptap/core";
import { DOMParser as ProseMirrorDOMParser, type ResolvedPos, type Schema } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import { MARKDOWN_FILE_NODE, MAX_MARKDOWN_PREVIEW_BYTES } from "@/lib/shared/markdown-file";

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]!);

export function isMarkdownLink(href: string) {
  try {
    return ["https:", "http:", "mailto:"].includes(new URL(href, "https://workloop.invalid").protocol);
  } catch {
    return false;
  }
}

export function isInMarkdownBlock(position: ResolvedPos) {
  for (let depth = position.depth; depth > 0; depth--) {
    if (position.node(depth).type.name === MARKDOWN_FILE_NODE) return true;
  }
  return false;
}

export function markdownLinkInputRule(allowed?: (state: EditorState) => boolean) {
  return new InputRule({
    find: /\[([^\[\]\n]+)\]\(([^()\s]+)\)$/,
    handler: ({ state, range, match }) => {
      const link = state.schema.marks.link;
      const [, label, href] = match;
      if ((allowed && !allowed(state)) || !link || !label || !href || !isMarkdownLink(href)) return null;
      state.tr.replaceWith(range.from, range.to, state.schema.text(label, [link.create({ href })])).removeStoredMark(link);
    },
  });
}

export const MarkdownLinkInput = Extension.create({
  name: "markdownLinkInput",
  addInputRules: () => [markdownLinkInputRule()],
});

const markdown = new Marked({
  gfm: true,
  renderer: {
    // Treat embedded HTML and images as text. Links are restricted to ordinary navigation.
    html: ({ text }) => escapeHtml(text),
    image: ({ text }) => escapeHtml(text),
    link({ href, tokens, title }) {
      const label = this.parser.parseInline(tokens);
      if (!isMarkdownLink(href)) return label;
      return `<a href="${escapeHtml(href)}"${title ? ` title="${escapeHtml(title)}"` : ""} target="_blank" rel="noopener noreferrer nofollow">${label}</a>`;
    },
    heading({ depth, tokens }) {
      const level = Math.min(depth, 3);
      return `<h${level}>${this.parser.parseInline(tokens)}</h${level}>\n`;
    },
    list(list) {
      if (!list.items.some((item) => item.task)) return false;
      const groups: { task: boolean; start: number; items: string[] }[] = [];
      list.items.forEach((item, index) => {
        const last = groups.at(-1);
        const group = last?.task === item.task ? last : { task: item.task, start: Number(list.start) + index, items: [] };
        if (group !== last) groups.push(group);
        if (item.task) {
          const content = this.parser.parse(item.tokens.filter((token) => token.type !== "checkbox"));
          group.items.push(`<li data-type="taskItem" data-checked="${item.checked === true}"><label><input type="checkbox" disabled${item.checked ? " checked" : ""}><span></span></label><div>${content}</div></li>`);
        } else {
          group.items.push(this.listitem(item));
        }
      });
      return groups.map(({ task, start, items }) => {
        if (task) return `<ul data-type="taskList">${items.join("")}</ul>`;
        if (list.ordered) return `<ol start="${start}">${items.join("")}</ol>`;
        return `<ul>${items.join("")}</ul>`;
      }).join("\n");
    },
  },
});

/** Only renderer-generated tags reach the editor or the read-only preview. */
export function renderMarkdown(text: string): string {
  return markdown.parse(text, { async: false });
}

export function markdownContent(schema: Schema, source: string) {
  const document = new DOMParser().parseFromString(renderMarkdown(source), "text/html");
  return ProseMirrorDOMParser.fromSchema(schema).parse(document.body).content;
}

/** Preserve normal text paste and rich HTML unless the clipboard explicitly offers Markdown. */
export function markdownFromClipboard(data: DataTransfer | null, preferMarkdown = false): string | null {
  if (!data) return null;
  const explicit = data.getData("text/markdown");
  const vscode = data.getData("vscode-editor-data");
  let fromMarkdownEditor = false;
  if (vscode) {
    try {
      fromMarkdownEditor = JSON.parse(vscode)?.mode === "markdown";
    } catch {
      // Some clipboard providers supply an incomplete metadata record.
    }
  }
  if (!explicit && !preferMarkdown && !fromMarkdownEditor && data.getData("text/html")) return null;
  const text = explicit || data.getData("text/plain");
  if (!text.trim() || text.length > MAX_MARKDOWN_PREVIEW_BYTES) return null;

  try {
    const tokens = markdown.lexer(text);
    let detected = !!explicit || fromMarkdownEditor;
    if (!detected) {
      markdown.walkTokens(tokens, (token) => {
        if (["heading", "blockquote", "list", "table", "hr", "strong", "em", "del", "codespan"].includes(token.type)
          || (token.type === "code" && /^\s*(?:`{3,}|~{3,})/.test(token.raw))
          || (token.type === "link" && token.raw.startsWith("["))) detected = true;
      });
    }
    return detected ? markdown.parser(tokens) : null;
  } catch {
    return null;
  }
}

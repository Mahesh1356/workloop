import { describe, expect, it } from "vitest";
import { markdownFromClipboard, renderMarkdown } from "@/components/editor/markdown";
import { isMarkdownFile, MARKDOWN_FILE_NODE } from "@/lib/shared/markdown-file";
import { contentFromState, stateFromContent } from "@/app/api/v1/docs/_lib/yjs";
import { docToHtml } from "@/app/api/v1/docs/_lib/html";
import { hasMarkdownAttachment, rewritePublicAttachments } from "@/app/api/v1/public/docs/_lib/public";
import { cleanHtml } from "@/lib/server/sanitize";

function clipboard(text: string, html = "", markdown = "") {
  const formats: Record<string, string> = { "text/plain": text, "text/html": html, "text/markdown": markdown };
  return { getData: (type: string) => formats[type] ?? "" } as DataTransfer;
}

describe("Markdown editor content", () => {
  it("recognizes Markdown and renders markup Tiptap can import", () => {
    const html = markdownFromClipboard(clipboard([
      "## Notes", "", "> A quote", "", "- [x] Shipped", "- Regular item", "",
      "| Name |", "| --- |", "| Report |", "", "```js", "const value = 42", "```", "",
      "[Reference](https://example.com)",
    ].join("\n")));
    expect(html).toContain("<h2>Notes</h2>");
    expect(html).toContain("<blockquote>");
    expect(html).toContain('data-type="taskItem" data-checked="true"');
    expect(html).toContain("<li>Regular item</li>");
    expect(html).toContain("<table>");
    expect(html).toContain('<code class="language-js">');
    expect(html).toContain('href="https://example.com"');
  });

  it("leaves ordinary text and rich clipboard data to the normal paste handler", () => {
    expect(markdownFromClipboard(clipboard("Ordinary text\nwith a bare https://example.com link"))).toBeNull();
    expect(markdownFromClipboard(clipboard("## Keep original HTML", "<p>Already rich</p>"))).toBeNull();
    expect(markdownFromClipboard(clipboard("", "<p>Already rich</p>", "## Explicit Markdown"))).toContain("<h2>Explicit Markdown</h2>");
  });

  it("keeps embedded HTML inert and removes unsafe link destinations", () => {
    const html = renderMarkdown("Hello <img src=x onerror=alert(1)>\n\n[Unsafe](javascript:alert(1))\n\n![Image](https://example.com/i.png)");
    expect(html).toContain("&lt;img");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("https://example.com/i.png");
  });

  it("keeps the file reference in Yjs and rewrites downloads only for the public page", () => {
    const fileId = "f71f5f03-5845-4aa4-9de3-c43afdb81f4b";
    const node = { type: MARKDOWN_FILE_NODE, attrs: { fileId, fileName: "project.md" } };
    const content = contentFromState(stateFromContent({ type: "doc", content: [node] }));
    expect(content.content?.[0]).toMatchObject(node);
    expect(hasMarkdownAttachment(content, fileId)).toBe(true);
    expect(hasMarkdownAttachment(content, "another-file")).toBe(false);
    const html = cleanHtml(docToHtml(rewritePublicAttachments(content, "public-token")));
    expect(html).toContain(`href="/api/v1/public/docs/public-token/files/${fileId}?download=1"`);
    expect(html).toContain(`data-markdown-file-id="${fileId}"`);
    expect(html).toContain("data-markdown-preview");
    expect(html).not.toContain("/api/v1/files/");
  });

  it("preserves formatted Markdown and legacy source attributes across serialization", () => {
    const source = '## Pasted notes\n\n<em title="untrusted">Literal HTML</em>';
    const pasted = { type: MARKDOWN_FILE_NODE, content: [{ type: "paragraph", content: [{ type: "text", text: "Bold", marks: [{ type: "bold" }] }] }] };
    const attached = { type: MARKDOWN_FILE_NODE, attrs: { source, fileId: "f71f5f03-5845-4aa4-9de3-c43afdb81f4b", fileName: "notes.md" } };
    const content = contentFromState(stateFromContent({ type: "doc", content: [pasted, attached] }));
    expect(content.content).toMatchObject([pasted, attached]);
    const html = cleanHtml(docToHtml(rewritePublicAttachments(content, "public-token")));
    expect(html.match(/data-markdown-input=/g)).toHaveLength(1);
    expect(html.match(/data-markdown-source=/g)).toHaveLength(1);
    expect(html).not.toContain('<em title="untrusted">');
    expect(html).toContain("Literal HTML");
    expect(html).toContain("<strong>Bold</strong>");
    expect(html).toContain("notes.md");
  });

  it("detects Markdown uploads from either the filename or media type", () => {
    expect(isMarkdownFile("Readme.MD", "text/plain")).toBe(true);
    expect(isMarkdownFile("notes.markdown", "")).toBe(true);
    expect(isMarkdownFile("notes", "text/markdown; charset=utf-8")).toBe(true);
    expect(isMarkdownFile("notes.txt", "text/plain")).toBe(false);
  });
});

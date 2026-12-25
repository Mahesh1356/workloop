import { describe, expect, it } from "vitest";
import { Node as PMNode } from "@tiptap/pm/model";
import { contentFromState, contentState, docSchema, restoreState, stateFromContent } from "@/app/api/v1/docs/_lib/yjs";
import { docToHtml } from "@/app/api/v1/docs/_lib/html";
import { cleanHtml } from "@/lib/server/sanitize";
import { toPlainText } from "@/lib/shared/tiptap";
import { tiptapToText } from "@/lib/shared/tiptap-text";

const t = (text: string, marks?: { type: string; attrs?: Record<string, unknown> }[]) => ({ type: "text", text, ...(marks ? { marks } : {}) });
const p = (...content: unknown[]) => ({ type: "paragraph", content });

/** A page with every block and style the docs editor can make beyond tickets. */
const everything = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 2, textAlign: "center", id: "h-1", "data-toc-id": "h-1" }, content: [t("Release plan")] },
    p(
      t("under", [{ type: "underline" }]),
      t(" "),
      t("marked", [{ type: "highlight", attrs: { color: "#fde68a" } }]),
      t(" "),
      t("red", [{ type: "textStyle", attrs: { color: "#dc2626" } }]),
      t(" H"),
      t("2", [{ type: "subscript" }]),
      t("O x"),
      t("2", [{ type: "superscript" }]),
      t(" "),
      t("漢字", [{ type: "rubyText", attrs: { rt: "kanji" } }]),
    ),
    { type: "paragraph", attrs: { textAlign: "right" }, content: [t("Area "), { type: "inlineMath", attrs: { latex: "\\pi r^2" } }] },
    { type: "blockMath", attrs: { latex: "E = mc^2" } },
    {
      type: "details",
      attrs: { open: true },
      content: [
        { type: "detailsSummary", content: [t("More about it")] },
        { type: "detailsContent", content: [p(t("Hidden until opened"))] },
      ],
    },
    { type: "codeBlock", attrs: { language: "ts" }, content: [t("const answer = 42;")] },
    { type: "youtube", attrs: { src: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", start: 0, width: 640, height: 360 } },
    { type: "twitch", attrs: { src: "https://www.twitch.tv/videos/123456789", width: 640, height: 360 } },
    { type: "audio", attrs: { src: "https://example.com/talk.mp3", controls: true } },
  ],
};

/** The parts of each node that must survive: type, attributes we set, text and marks. */
function shape(json: unknown): unknown {
  return JSON.parse(JSON.stringify(json), (_k, v) => (v === null ? undefined : v));
}

describe("docs schema: every docs block survives every save path", () => {
  it("is valid for the shared schema", () => {
    const node = PMNode.fromJSON(docSchema(), everything);
    expect(node.childCount).toBe(everything.content.length);
    node.check();
  });

  it("round-trips through live editing (Yjs) unchanged", () => {
    const back = contentFromState(stateFromContent(everything));
    expect(shape(back)).toMatchObject(shape(everything) as object);
  });

  it("keeps everything through a restore and a save from the phone app", () => {
    const empty = stateFromContent({ type: "doc", content: [p(t("old"))] });
    const restored = contentFromState(restoreState(empty, everything).state);
    expect(shape(restored)).toMatchObject(shape(everything) as object);
    const saved = contentFromState(contentState(empty, everything, "Plan").state);
    expect(shape(saved)).toMatchObject(shape(everything) as object);
  });

  it("renders a public page with the new blocks, cleaned", () => {
    const html = cleanHtml(docToHtml(everything));
    expect(html).toContain("<u>under</u>");
    expect(html).toMatch(/<mark[^>]*background-color:\s*#fde68a/);
    expect(html).toMatch(/<span[^>]*color:\s*#dc2626/);
    expect(html).toContain("<sub>2</sub>");
    expect(html).toContain("<sup>2</sup>");
    expect(html).toMatch(/<h2[^>]*text-align:\s*center/);
    expect(html).toMatch(/<h2[^>]*id="h-1"/);
    expect(html).toMatch(/<details[^>]*open/);
    expect(html).toContain("<summary>More about it</summary>");
    // Maths is drawn as MathML, which browsers show without any script.
    expect(html).toContain("<math");
    expect(html).toContain("<mi>π</mi>");
    expect(html).toMatch(/<math[^>]*display="block"/);
    expect(html).toMatch(/<iframe[^>]*src="https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
    expect(html).toMatch(/<iframe[^>]*src="https:\/\/player\.twitch\.tv\//);
    expect(html).toMatch(/<audio[^>]*src="https:\/\/example\.com\/talk\.mp3"/);
    expect(html).not.toMatch(/<script|onerror|javascript:/i);
  });

  it("drops embeds from other sites and scripts in styles on public pages", () => {
    const bad = cleanHtml('<iframe src="https://evil.example/x"></iframe><span style="color: red; background: url(javascript:alert(1))">x</span>');
    expect(bad).not.toContain("evil.example");
    expect(bad).not.toContain("javascript");
  });

  it("keeps the words for search and writes them for the AI connection", () => {
    const text = toPlainText(everything);
    for (const w of ["Release plan", "marked", "More about it", "Hidden until opened", "const answer", "E = mc^2", "\\pi r^2"]) expect(text).toContain(w);
    const md = tiptapToText(everything);
    expect(md).toContain("## Release plan");
    expect(md).toContain("$\\pi r^2$");
    expect(md).toContain("$$\nE = mc^2\n$$");
    expect(md).toContain("<details>\n<summary>More about it</summary>\n\nHidden until opened\n</details>");
    expect(md).toContain("```ts\nconst answer = 42;\n```");
    expect(md).toContain("[YouTube video](https://www.youtube.com/watch?v=dQw4w9WgXcQ)");
    expect(md).toContain("[Twitch video](https://www.twitch.tv/videos/123456789)");
    expect(md).toContain("[Audio](https://example.com/talk.mp3)");
    expect(md).toContain("H~2~O");
    expect(md).toContain("x^2^");
    expect(md).toContain("<u>under</u>");
    expect(md).toContain("==marked==");
  });
});

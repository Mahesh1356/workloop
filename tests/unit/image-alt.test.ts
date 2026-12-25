import { describe, expect, it } from "vitest";
import { docToHtml } from "@/app/api/v1/docs/_lib/html";
import { cleanHtml } from "@/lib/server/sanitize";
import { tiptapToText } from "@/lib/shared/tiptap-text";

const page = (alt: string | null) => ({
  type: "doc",
  content: [{ type: "image", attrs: { src: "/api/v1/files/abc", alt, fileId: "abc" } }],
});

describe("image alt text", () => {
  it("is written on public pages, and empty (not missing) until someone describes the image", () => {
    expect(cleanHtml(docToHtml(page("A chart of last week's tickets")))).toContain('alt="A chart of last week\'s tickets"');
    expect(cleanHtml(docToHtml(page(null)))).toContain('alt=""');
  });

  it("is what the AI connection reads", () => {
    expect(tiptapToText(page("Login screen"))).toContain("![Login screen](/api/v1/files/abc)");
    expect(tiptapToText(page(null))).toContain("![image](/api/v1/files/abc)");
  });
});

import { describe, expect, it } from "vitest";
import { textToTiptap, tiptapToText } from "@/lib/shared/tiptap-text";

describe("tiptap text", () => {
  it("round-trips headings, paragraphs, bullets and to-dos", () => {
    const text = "# Plan\n\nShip it on Friday.\n\n- one\n- two\n\n- [ ] write tests\n- [x] fix bug";
    const doc = textToTiptap(text);
    expect(tiptapToText(doc)).toBe("# Plan\n\nShip it on Friday.\n\n- one\n- two\n\n- [ ] write tests\n- [x] fix bug");
  });
  it("shows mentions and marks", () => {
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "see " }, { type: "mention", attrs: { kind: "item", label: "WL-3" } }, { type: "text", text: " now", marks: [{ type: "bold" }] }] }] };
    expect(tiptapToText(doc)).toBe("see WL-3** now**");
  });
});

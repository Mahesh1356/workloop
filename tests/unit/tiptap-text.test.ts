import { describe, expect, it } from "vitest";
import { textToTiptap, tiptapToText } from "@/lib/shared/tiptap-text";

describe("tiptap text", () => {
  it("round-trips headings, paragraphs, bullets and to-dos", () => {
    const text = "# Plan\n\nShip it on Friday.\n\n- one\n- two\n\n- [ ] write tests\n- [x] fix bug";
    const doc = textToTiptap(text);
    expect(tiptapToText(doc)).toBe("# Plan\n\nShip it on Friday.\n\n- one\n- two\n\n- [ ] write tests\n- [x] fix bug");
  });
  it("writes a table as a Markdown table with a header line", () => {
    const cell = (type: string, text: string) => ({ type, content: text ? [{ type: "paragraph", content: [{ type: "text", text }] }] : [{ type: "paragraph" }] });
    const doc = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            { type: "tableRow", content: [cell("tableHeader", "Step"), cell("tableHeader", "Owner")] },
            { type: "tableRow", content: [cell("tableCell", "Design"), cell("tableCell", "Priya | Sam")] },
            { type: "tableRow", content: [cell("tableCell", "Build")] },
          ],
        },
      ],
    };
    expect(tiptapToText(doc)).toBe("| Step | Owner |\n| --- | --- |\n| Design | Priya \\| Sam |\n| Build |  |");
  });
  it("escapes backslashes in a cell so they can't break the table", () => {
    const row = (...texts: string[]) => ({ type: "tableRow", content: texts.map((text) => ({ type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text }] }] })) });
    const doc = { type: "doc", content: [{ type: "table", content: [row("Path", "Note"), row("C:\\temp\\", "a\\|b")] }] };
    expect(tiptapToText(doc)).toBe("| Path | Note |\n| --- | --- |\n| C:\\\\temp\\\\ | a\\\\\\|b |");
  });
  it("writes nothing for an empty table", () => {
    expect(tiptapToText({ type: "doc", content: [{ type: "table", content: [] }] })).toBe("");
  });
  it("shows mentions and marks", () => {
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "see " }, { type: "mention", attrs: { kind: "item", label: "WL-3" } }, { type: "text", text: " now", marks: [{ type: "bold" }] }] }] };
    expect(tiptapToText(doc)).toBe("see WL-3** now**");
  });
});

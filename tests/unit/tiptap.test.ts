import { describe, expect, it } from "vitest";
import { imageSources, mapImages, toPlainText, withoutLocalImages } from "@/lib/shared/tiptap";

const img = (src: string, fileId: string | null = null) => ({ type: "image", attrs: { src, alt: "shot.png", fileId } });

/** A description with an image at the top level, one inside a table cell and some text. */
const doc = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Steps to reproduce" }] },
    img("blob:local-1"),
    {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [
            { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "Before" }] }] },
            { type: "tableCell", content: [img("/api/v1/files/stored-1", "stored-1")] },
          ],
        },
      ],
    },
  ],
};

describe("tiptap helpers", () => {
  it("lists every image address, including images inside tables", () => {
    expect(imageSources(doc)).toEqual(["blob:local-1", "/api/v1/files/stored-1"]);
    expect(imageSources(null)).toEqual([]);
  });

  it("replaces image addresses and keeps everything else", () => {
    const out = mapImages(doc, (a) => (a.src === "blob:local-1" ? { ...a, src: "/api/v1/files/new-1", fileId: "new-1" } : a));
    expect(imageSources(out)).toEqual(["/api/v1/files/new-1", "/api/v1/files/stored-1"]);
    expect(out.content[1]).toEqual(img("/api/v1/files/new-1", "new-1"));
    expect(out.content[0]).toEqual(doc.content[0]);
    // The original document is left as it was.
    expect(imageSources(doc)[0]).toBe("blob:local-1");
  });

  it("takes out images the callback drops", () => {
    const out = mapImages(doc, (a) => (String(a.src).startsWith("blob:") ? null : a));
    expect(imageSources(out)).toEqual(["/api/v1/files/stored-1"]);
    expect(out.content).toHaveLength(2);
    expect(toPlainText(out)).toBe("Steps to reproduce\nBefore");
  });

  it("withoutLocalImages drops previews of images still uploading and keeps stored ones", () => {
    const out = withoutLocalImages(doc);
    expect(imageSources(out)).toEqual(["/api/v1/files/stored-1"]);
    expect(imageSources(doc)).toHaveLength(2);
  });
});

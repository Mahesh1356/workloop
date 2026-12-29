import { describe, expect, it } from "vitest";
import { docSlashItems } from "@/components/docs/doc-blocks";
import { findEmojis } from "@/components/docs/emoji-suggest";

describe("docs '/' menu", () => {
  const items = docSlashItems({ pickImage: () => {}, pickFile: () => {}, ask: () => {} });

  it("keeps the shared blocks and adds the page-only ones once each", () => {
    const ids = items.map((i) => i.id);
    for (const id of ["table", "image", "details", "math-block", "math-inline", "youtube", "twitch", "audio", "file", "markdown-file", "emoji", "hr", "mention"]) {
      expect(ids.filter((x) => x === id)).toHaveLength(1);
    }
  });

  it("puts the page blocks after Image and before Divider", () => {
    const ids = items.map((i) => i.id);
    expect(ids.indexOf("details")).toBeGreaterThan(ids.indexOf("image"));
    expect(ids.indexOf("emoji")).toBeLessThan(ids.indexOf("hr"));
  });
});

describe("emoji search", () => {
  it("suggests popular emoji before anything is typed", async () => {
    const hits = await findEmojis("");
    expect(hits.length).toBeGreaterThan(3);
    expect(hits.map((h) => h.emoji)).toContain("👍");
  });

  it("finds by short code, best matches first", async () => {
    expect((await findEmojis("rocket"))[0]?.emoji).toBe("🚀");
    expect((await findEmojis("rock")).map((h) => h.emoji)).toEqual(expect.arrayContaining(["🪨", "🚀"]));
    // Any of an emoji's short codes works (👍 is both "+1" and "thumbsup").
    expect((await findEmojis("thumbsup"))[0]?.emoji).toBe("👍");
  });
});

import { describe, expect, it } from "vitest";
import { commentAnchor, commentIdFromHash } from "@/components/items/comments";

describe("links to one comment", () => {
  const id = "0b9a3c1e-5f2d-4c7a-9e1b-2d3f4a5b6c7d";

  it("adds #comment-<id> to the ticket address", () => {
    expect(`#${commentAnchor(id)}`).toBe(`#comment-${id}`);
  });

  it("reads the comment back from the address, and ignores anything else", () => {
    expect(commentIdFromHash(`#comment-${id}`)).toBe(id);
    expect(commentIdFromHash(`#comment-${id.toUpperCase()}`)).toBe(id);
    expect(commentIdFromHash("#comment-123")).toBeNull();
    expect(commentIdFromHash("#description")).toBeNull();
    expect(commentIdFromHash("")).toBeNull();
  });
});

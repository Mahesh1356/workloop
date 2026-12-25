import { describe, expect, it } from "vitest";
import { isRankKey, rankBetween, ranksBetween } from "@/lib/shared/rank";

describe("board positions", () => {
  it("tells real position keys from bad ones", () => {
    expect(isRankKey(rankBetween(null, null))).toBe(true);
    expect(isRankKey("a1")).toBe(true);
    expect(isRankKey("n")).toBe(false);
    expect(isRankKey("")).toBe(false);
  });

  it("places after a bad neighbour instead of crashing", () => {
    // A ticket once saved with "n" broke creating every ticket after it.
    const k = rankBetween("n", null);
    expect(isRankKey(k)).toBe(true);
    expect(isRankKey(rankBetween("a1", "n"))).toBe(true);
    expect(rankBetween("a1", "n") > "a1").toBe(true);
    expect(ranksBetween("n", null, 3).every(isRankKey)).toBe(true);
  });

  it("still places between two good neighbours", () => {
    const k = rankBetween("a1", "a2");
    expect(k > "a1" && k < "a2").toBe(true);
  });
});

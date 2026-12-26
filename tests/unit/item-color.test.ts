import { describe, expect, it } from "vitest";
import { hueColor, hueIconColor, hueOf } from "@/lib/shared/item-color";

describe("item colours", () => {
  it("gives the same id the same colour every time, and stays in 0–359", () => {
    const id = "ceae0aed-b952-44ee-a3db-f2ab15deeeee";
    expect(hueColor(id)).toBe(hueColor(id));
    expect(hueOf(id)).toBeGreaterThanOrEqual(0);
    expect(hueOf(id)).toBeLessThan(360);
    expect(hueIconColor(id)).toContain(` ${hueOf(id)})`);
  });

  it("spreads different ids over different hues", () => {
    const ids = ["a1", "b2", "c3", "d4", "e5", "f6", "g7", "h8"];
    expect(new Set(ids.map(hueOf)).size).toBeGreaterThan(4);
  });
});

import { describe, expect, it } from "vitest";
import { dateToPlain, dayDiff, pct, plainToDate, sprintDay, sprintRange } from "@/components/planning/utils";
import { rankBetween } from "@/lib/shared/rank";

describe("planning utils", () => {
  it("round-trips plain dates through local Date without shifting", () => {
    for (const d of ["2026-01-01", "2026-03-29", "2026-10-25", "2026-12-31"]) expect(dateToPlain(plainToDate(d)!)).toBe(d);
  });
  it("reads sprint days from the stored UTC midnight", () => {
    expect(sprintDay("2026-12-28T00:00:00+00:00")).toBe("2026-12-28");
    expect(sprintDay(null)).toBeNull();
  });
  it("counts days across months and DST", () => {
    expect(dayDiff("2026-12-28", "2027-01-10")).toBe(13);
    expect(dayDiff("2026-03-27", "2026-03-30")).toBe(3);
  });
  it("formats ranges and percentages", () => {
    expect(sprintRange({ start_at: null, end_at: null })).toBe("No dates");
    expect(pct(3, 6)).toBe(50);
    expect(pct(1, 0)).toBe(0);
  });
  it("ranks between neighbours stay ordered", () => {
    const a = rankBetween(null, null);
    const b = rankBetween(a, null);
    const mid = rankBetween(a, b);
    expect(a < mid && mid < b).toBe(true);
  });
});

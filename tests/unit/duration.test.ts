import { describe, expect, it } from "vitest";
import { formatMinutes, parseDuration, timeSummary } from "@/lib/shared/duration";

describe("time spent (WL-24)", () => {
  it("reads Jira-style durations", () => {
    expect(parseDuration("1w 2d 3h 30m")).toBe(2400 + 960 + 180 + 30);
    expect(parseDuration("1.5h")).toBe(90);
    expect(parseDuration("90m")).toBe(90);
    expect(parseDuration("2")).toBe(120);
    expect(parseDuration(" 1d4h ")).toBe(720);
    expect(parseDuration("0,5h")).toBe(30);
  });
  it("refuses what isn't a time", () => {
    for (const t of ["", "abc", "0", "3x", "2h abc", "h"]) expect(parseDuration(t)).toBeNull();
  });
  it("formats minutes with 8-hour days", () => {
    expect(formatMinutes(150)).toBe("2h 30m");
    expect(formatMinutes(720)).toBe("1d 4h");
    expect(formatMinutes(45)).toBe("45m");
    expect(formatMinutes(0)).toBe("0m");
  });
  it("compares time spent with the estimate", () => {
    expect(timeSummary(90, 2)).toEqual({ spent: 90, estimate: 120, left: 30, over: 0, pct: 75 });
    expect(timeSummary(180, 2)).toMatchObject({ left: 0, over: 60, pct: 100 });
    expect(timeSummary(30, null)).toMatchObject({ estimate: null, left: null, pct: null });
  });
});

import { describe, expect, it } from "vitest";
import { formatWorkMinutes, workTimeSummary } from "@/lib/shared/work-time";

describe("automatic time tracking (WL-24)", () => {
  it("formats minutes with 8-hour working days", () => {
    expect(formatWorkMinutes(150)).toBe("2h 30m");
    expect(formatWorkMinutes(720)).toBe("1d 4h");
    expect(formatWorkMinutes(45)).toBe("45m");
    expect(formatWorkMinutes(0)).toBe("0m");
    expect(formatWorkMinutes(2400)).toBe("5d");
  });
  it("compares working time with the estimate", () => {
    expect(workTimeSummary(90, 2)).toEqual({ estimate: 120, left: 30, over: 0, pct: 75 });
    expect(workTimeSummary(180, 2)).toMatchObject({ left: 0, over: 60, pct: 100 });
    expect(workTimeSummary(30, null)).toEqual({ estimate: null, left: null, over: 0, pct: null });
  });
});

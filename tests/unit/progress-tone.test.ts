import { describe, expect, it } from "vitest";
import { progressColor, progressTone, timeUsedPct } from "@/lib/shared/progress-tone";

describe("progress bar colours", () => {
  it("finished is green, late is red", () => {
    expect(progressTone(100, { late: true })).toBe("green");
    expect(progressTone(90, { late: true })).toBe("red");
  });

  it("with a deadline, compares progress with time used", () => {
    expect(progressTone(50, { timeUsedPct: 50 })).toBe("green");
    expect(progressTone(46, { timeUsedPct: 50 })).toBe("green");
    expect(progressTone(40, { timeUsedPct: 50 })).toBe("yellow");
    expect(progressTone(20, { timeUsedPct: 50 })).toBe("red");
    expect(progressTone(5, { timeUsedPct: 0 })).toBe("green");
  });

  it("without a deadline, goes yellow, blue, green as it fills", () => {
    expect(progressTone(10)).toBe("yellow");
    expect(progressTone(50)).toBe("blue");
    expect(progressTone(80)).toBe("green");
    expect(progressColor(80)).toBe("var(--tone-green)");
  });

  it("works out time used between two dates", () => {
    const start = "2026-12-01T00:00:00Z", end = "2026-12-11T00:00:00Z";
    expect(timeUsedPct(start, end, Date.parse("2026-12-06T00:00:00Z"))).toBe(50);
    expect(timeUsedPct(start, end, Date.parse("2026-11-01T00:00:00Z"))).toBe(0);
    expect(timeUsedPct(start, end, Date.parse("2027-01-01T00:00:00Z"))).toBe(100);
    expect(timeUsedPct(null, end)).toBeNull();
    expect(timeUsedPct(end, start)).toBeNull();
  });
});

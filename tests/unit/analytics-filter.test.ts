import { describe, expect, it } from "vitest";
import {
  EMPTY_FILTER, decodeFilter, encodeFilter, filterSchema, mergeFilters, rangeLabel, resolveRange,
} from "@/lib/shared/analytics-filter";

describe("analytics filter (WL-18)", () => {
  it("resolves quick ranges for a given day", () => {
    const today = "2026-12-26";
    expect(resolveRange({ preset: "7d" }, today)).toEqual({ from: "2026-12-20", to: today });
    expect(resolveRange({ preset: "30d" }, today)).toEqual({ from: "2026-11-27", to: today });
    expect(resolveRange({ preset: "this_month" }, today)).toEqual({ from: "2026-12-01", to: today });
    expect(resolveRange({ preset: "last_month" }, today)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(resolveRange({ preset: "this_quarter" }, today)).toEqual({ from: "2026-10-01", to: today });
    expect(resolveRange({ preset: "last_quarter" }, today)).toEqual({ from: "2026-07-01", to: "2026-09-30" });
    expect(resolveRange({ preset: "this_year" }, today)).toEqual({ from: "2026-01-01", to: today });
    // January rolls back to the previous year
    expect(resolveRange({ preset: "last_month" }, "2027-01-10")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(resolveRange({ preset: "last_quarter" }, "2027-02-10")).toEqual({ from: "2026-10-01", to: "2026-12-31" });
    expect(resolveRange({ preset: "last_month" }, "2028-03-05")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });

  it("uses custom dates and labels them", () => {
    const r = { preset: "custom" as const, from: "2026-03-01", to: "2026-04-15" };
    expect(resolveRange(r, "2026-12-26")).toEqual({ from: "2026-03-01", to: "2026-04-15" });
    expect(rangeLabel(r, (d) => d)).toBe("2026-03-01 – 2026-04-15");
    expect(rangeLabel({ preset: "30d" }, (d) => d)).toBe("Last 30 days");
  });

  it("validates conditions and ranges", () => {
    expect(filterSchema.safeParse({ range: { preset: "custom" } }).success).toBe(false);
    expect(filterSchema.safeParse({ range: { preset: "custom", from: "2026-05-01", to: "2026-04-01" } }).success).toBe(false);
    expect(filterSchema.safeParse({ where: [{ field: "status", op: "is", values: [] }] }).success).toBe(false);
    expect(filterSchema.safeParse({ where: [{ field: "assignee", op: "empty" }] }).success).toBe(true);
    expect(filterSchema.safeParse({ where: [{ field: "field", op: "is", values: ["x"] }] }).success).toBe(false);
    expect(filterSchema.safeParse({ where: [{ field: "nope", values: ["x"] }] }).success).toBe(false);
    expect(filterSchema.parse({})).toEqual(EMPTY_FILTER);
  });

  it("adds a widget's filter on top of the dashboard's", () => {
    const base = { range: { preset: "90d" as const }, where: [{ field: "project" as const, op: "is" as const, values: ["p1"] }] };
    const merged = mergeFilters(base, { where: [{ field: "priority", op: "is", values: ["high"] }] });
    expect(merged.range).toEqual({ preset: "90d" });
    expect(merged.where).toHaveLength(2);
    expect(mergeFilters(base, { range: { preset: "7d" } }).range).toEqual({ preset: "7d" });
    expect(mergeFilters(base, null)).toBe(base);
  });

  it("round-trips through the URL, and ignores junk", () => {
    const f = { range: { preset: "custom" as const, from: "2026-01-01", to: "2026-02-01" }, where: [{ field: "label" as const, op: "is" as const, values: ["café", "ünï"] }] };
    const s = encodeFilter(f);
    expect(s).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeFilter(s)).toEqual(f);
    expect(decodeFilter("not-a-filter")).toBeNull();
    expect(decodeFilter(null)).toBeNull();
  });
});

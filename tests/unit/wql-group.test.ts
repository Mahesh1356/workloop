import { describe, expect, it } from "vitest";
import { checkWql } from "@/lib/shared/wql/check";
import { CHART_TEMPLATES, changePct, weekOf } from "@/lib/shared/wql/group";
import { widgetSchema } from "@/lib/shared/dashboard-widgets";

describe("WQL grouping", () => {
  it("weeks start on Monday", () => {
    expect(weekOf("2027-01-06")).toBe("2027-01-04"); // a Wednesday
    expect(weekOf("2027-01-04T10:00:00Z")).toBe("2027-01-04");
    expect(weekOf("2027-01-03")).toBe("2026-12-28"); // a Sunday
  });

  it("every ready-made chart has a valid query and saves as a widget", () => {
    for (const t of CHART_TEMPLATES) {
      expect(() => checkWql(t.wql), t.key).not.toThrow();
      if (t.wql2) expect(() => checkWql(t.wql2!), t.key).not.toThrow();
      const w = widgetSchema.safeParse({ id: "abc", kind: t.kind ?? "wql_chart", size: t.kind === "wql_table" ? "l" : "m", title: t.title, wql: t.wql, wql2: t.wql2, label: t.label, label2: t.label2, columns: t.columns, split: t.split, by: t.group, measure: t.measure, chart: t.chart });
      expect(w.success, t.key).toBe(true);
    }
  });

  it("works out the change between two numbers", () => {
    expect(changePct(12, 10)).toBe(20);
    expect(changePct(5, 10)).toBe(-50);
    expect(changePct(3, 0)).toBeNull();
  });

  it("refuses unknown chart settings", () => {
    expect(widgetSchema.safeParse({ id: "abc", kind: "wql_table", size: "l", columns: ["key", "colour"] }).success).toBe(false);
    expect(widgetSchema.safeParse({ id: "abc", kind: "wql_chart", size: "m", by: "colour" }).success).toBe(false);
    expect(widgetSchema.safeParse({ id: "abc", kind: "wql_chart", size: "m", chart: "pie3d" }).success).toBe(false);
  });
});

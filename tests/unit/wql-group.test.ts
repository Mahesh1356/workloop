import { describe, expect, it } from "vitest";
import { checkWql } from "@/lib/shared/wql/check";
import { CHART_TEMPLATES, weekOf } from "@/lib/shared/wql/group";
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
      const w = widgetSchema.safeParse({ id: "abc", kind: "wql_chart", size: "m", title: t.title, wql: t.wql, by: t.group, measure: t.measure, chart: t.chart });
      expect(w.success, t.key).toBe(true);
    }
  });

  it("refuses unknown chart settings", () => {
    expect(widgetSchema.safeParse({ id: "abc", kind: "wql_chart", size: "m", by: "colour" }).success).toBe(false);
    expect(widgetSchema.safeParse({ id: "abc", kind: "wql_chart", size: "m", chart: "pie3d" }).success).toBe(false);
  });
});

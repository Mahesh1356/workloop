import { describe, expect, it } from "vitest";
import { analyticsTable, exportFileName, toCsv } from "@/lib/shared/analytics-csv";

describe("analytics CSV (WL-23)", () => {
  it("turns each widget kind into a table with plain column names", () => {
    expect(analyticsTable("kpis", { totals: { created: 4, done: 1, done_prev: 0, open: 3, overdue: 1, avg_cycle_days: 2.5 } }).rows[3]).toEqual(["Open now", 3]);
    expect(analyticsTable("throughput", { weeks: [{ week: "2026-12-21", created: 2, done: 1 }] })).toEqual({ head: ["Week starting", "Created", "Done"], rows: [["2026-12-21", 2, 1]] });
    const h = analyticsTable("health", [{ project: { name: "Web" }, health: "at_risk", reason: "Late", open: 1, done: 2, total: 3, overdue: 0, open_points: 5, pace: 1.5, projected: "2027-01-10", milestone: { name: "v2", target_date: "2027-01-08" } }]);
    expect(h.rows[0]).toEqual(["Web", "At risk", "Late", 1, 2, 3, 0, 5, 1.5, "2027-01-10", "v2", "2027-01-08"]);
    expect(analyticsTable("sprints", { sprints: [{ name: "S1", start: "2026-12-01T09:00:00+00:00", end: "2026-12-14T09:00:00+00:00" }] }).rows[0]!.slice(3, 5)).toEqual(["2026-12-01", "2026-12-14"]);
    expect(analyticsTable("breakdown", { group: "assignee", rows: [] }).head[0]).toBe("Assignee");
    expect(analyticsTable("breakdown", { group: "field:0a2b0bf0-0000-4000-8000-000000000000", rows: [] }).head[0]).toBe("Field value");
    expect(analyticsTable("nope", {})).toEqual({ head: [], rows: [] });
    expect(analyticsTable("overdue", null).rows).toEqual([]);
  });

  it("writes CSV that spreadsheets open safely", () => {
    const csv = toCsv({ head: ["Key", "Title", "Days"], rows: [["WL-1", 'Say "hi", then go', 3], ["WL-2", "=HYPERLINK(\"x\")", null], ["WL-3", "-5 on the board", -5]] });
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe("Key,Title,Days");
    expect(lines[1]).toBe('WL-1,"Say ""hi"", then go",3');
    expect(lines[2]).toBe(`WL-2,"'=HYPERLINK(""x"")",`);
    expect(lines[3]).toBe("WL-3,'-5 on the board,-5");
    expect(lines.at(-1)).toBe("");
  });

  it("names files after the widget and its dates", () => {
    expect(exportFileName("Overdue: Q4/Team", "2026-10-01", "2026-12-31")).toBe("Overdue Q4 Team 2026-10-01 to 2026-12-31.csv");
    expect(exportFileName("  ", null, null)).toBe("Workloop export.csv");
  });
});

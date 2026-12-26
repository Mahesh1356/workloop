import { describe, expect, it } from "vitest";
import {
  MAX_WIDGETS, WIDGETS, canUseWidget, defaultWidgets, forbiddenKinds, widgetSchema, widgetsSchema,
} from "@/lib/shared/dashboard-widgets";

describe("dashboard widgets (WL-19)", () => {
  it("starts a dashboard with every widget the person may see", () => {
    expect(defaultWidgets([]).map((w) => w.kind)).toEqual(["kpis", "health", "throughput", "overdue"]);
    expect(defaultWidgets(["analytics.people_teams"]).map((w) => w.kind)).toContain("workload");
    for (const w of defaultWidgets(["analytics.people_all"])) {
      expect(widgetSchema.safeParse(w).success).toBe(true);
    }
  });

  it("needs a people permission for workload", () => {
    expect(canUseWidget("workload", [])).toBe(false);
    expect(canUseWidget("workload", ["analytics.people_projects"])).toBe(true);
    expect(canUseWidget("overdue", [])).toBe(true);
    expect(canUseWidget("nope", ["analytics.people_all"])).toBe(false);
    expect(forbiddenKinds([{ kind: "overdue" }, { kind: "workload" }, { kind: "workload" }], [])).toEqual(["workload"]);
  });

  it("checks kinds, sizes, ids and how many", () => {
    expect(widgetSchema.safeParse({ id: "a", kind: "overdue", size: "s" }).success).toBe(true);
    // A chart can't be squeezed into one column.
    expect(widgetSchema.safeParse({ id: "a", kind: "throughput", size: "s" }).success).toBe(false);
    expect(widgetSchema.safeParse({ id: "a", kind: "pie", size: "m" }).success).toBe(false);
    expect(widgetSchema.safeParse({ id: "a b", kind: "overdue", size: "m" }).success).toBe(false);
    expect(widgetsSchema.safeParse([{ id: "a", kind: "overdue", size: "m" }, { id: "a", kind: "health", size: "m" }]).success).toBe(false);
    const many = Array.from({ length: MAX_WIDGETS + 1 }, (_, i) => ({ id: `w${i}`, kind: "overdue", size: "m" }));
    expect(widgetsSchema.safeParse(many).success).toBe(false);
  });

  it("keeps a widget's own filter", () => {
    const w = widgetSchema.parse({
      id: "x", kind: "overdue", size: "m",
      filter: { range: { preset: "30d" }, where: [{ field: "team", op: "is", values: ["00000000-0000-0000-0000-000000000000"] }] },
    });
    expect(w.filter?.where?.[0]).toMatchObject({ field: "team", op: "is" });
    expect(w.filter?.range?.preset).toBe("30d");
  });

  it("offers a default size each widget allows", () => {
    for (const w of WIDGETS) expect(w.sizes as readonly string[]).toContain(w.defaultSize);
  });
});

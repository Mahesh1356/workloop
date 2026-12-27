import { describe, expect, it } from "vitest";
import { orderSlugs } from "@/lib/shared/tab-order";
import { DASHBOARD_KINDS, OVERVIEW_KINDS, defaultOverview, overviewSchema } from "@/lib/shared/dashboard-widgets";

const STANDARD = ["", "board", "list", "timeline", "settings"];

describe("project tab order", () => {
  it("uses the standard order until someone moves a tab", () => {
    expect(orderSlugs(STANDARD, null)).toEqual(STANDARD);
    expect(orderSlugs(STANDARD, [])).toEqual(STANDARD);
  });

  it("keeps the saved order, drops unknown tabs and slots new ones in after their neighbour", () => {
    expect(orderSlugs(STANDARD, ["settings", "list", "", "board", "timeline"])).toEqual(["settings", "list", "", "board", "timeline"]);
    // "timeline" is new to this person: it goes right after "list", as in the standard order.
    expect(orderSlugs(STANDARD, ["board", "", "list", "gone", "settings"])).toEqual(["board", "", "list", "timeline", "settings"]);
    // A new first tab goes first.
    expect(orderSlugs(STANDARD, ["board", "list"])[0]).toBe("");
  });
});

describe("project overview widgets", () => {
  it("starts with the cards the overview always had; kanban has no active sprint", () => {
    expect(defaultOverview("scrum").map((w) => w.kind)).toContain("ov_sprint");
    expect(defaultOverview("kanban").map((w) => w.kind)).not.toContain("ov_sprint");
    expect(overviewSchema.safeParse(defaultOverview("scrum")).success).toBe(true);
  });

  it("takes overview cards and project charts, not cross-project widgets", () => {
    expect(OVERVIEW_KINDS).toContain("cycle_time");
    expect(OVERVIEW_KINDS).not.toContain("health");
    expect(OVERVIEW_KINDS).not.toContain("workload");
    expect(DASHBOARD_KINDS).not.toContain("ov_stats");
    expect(overviewSchema.safeParse([{ id: "a", kind: "health", size: "xl" }]).success).toBe(false);
  });
});

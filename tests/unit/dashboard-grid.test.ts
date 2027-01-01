import { describe, expect, it } from "vitest";
import { GRID, arrangeGrid, rowsFor, widgetSchema, withLayout, type DashboardWidget } from "@/lib/shared/dashboard-widgets";

const w = (id: string, kind: DashboardWidget["kind"], size: DashboardWidget["size"], layout?: DashboardWidget["layout"]): DashboardWidget =>
  ({ id, kind, size, ...(layout ? { layout } : {}) }) as DashboardWidget;
const px = (rows: number) => rows * GRID.rowHeight - GRID.gap;

describe("dashboard grid", () => {
  it("lays out an untouched dashboard in its classic order and widths, each card as tall as its content", () => {
    const ws = [w("k", "kpis", "xl"), w("h", "health", "xl"), w("t", "throughput", "m"), w("o", "overdue", "m")];
    const m = new Map([["k", 120], ["h", 360], ["t", 340], ["o", 420]]);
    const g = arrangeGrid(ws, m);
    expect(g.get("k")).toMatchObject({ x: 0, y: 0, w: 12, h: rowsFor(120) });
    expect(g.get("h")).toMatchObject({ x: 0, y: rowsFor(120), w: 12 });
    expect(g.get("t")).toMatchObject({ x: 0, w: 6 });
    expect(g.get("o")).toMatchObject({ x: 6, w: 6, h: rowsFor(420) });
    // Nothing is cut off: every card gets at least its content's height.
    for (const [id, h] of m) expect(px(g.get(id)!.h)).toBeGreaterThanOrEqual(h);
    // The shorter card beside a taller one stretches to line up, leaving no hole.
    expect(g.get("t")!.h).toBe(g.get("o")!.h);
  });

  it("packs cards upward like photos and keeps hand-set heights", () => {
    const ws = [
      w("a", "throughput", "m", { x: 0, y: 0, w: 6 }),
      w("b", "overdue", "m", { x: 6, y: 0, w: 6, height: 600 }),
      w("c", "cycle_time", "m", { x: 0, y: 50, w: 6 }),
    ];
    const g = arrangeGrid(ws, new Map([["a", 200], ["c", 200]]));
    expect(g.get("b")!.h).toBe(rowsFor(600));
    // c sits straight under a, beside the tall b, not below it.
    expect(g.get("c")!.y).toBe(g.get("a")!.y + g.get("a")!.h);
  });

  it("uses the two-column widths on a medium screen", () => {
    const g = arrangeGrid([w("a", "overdue", "s"), w("b", "throughput", "m")], new Map(), { medium: true });
    expect(g.get("a")!.w).toBe(6);
    expect(g.get("b")!.w).toBe(12);
  });

  it("reads an older layout's row height without using it, and places a new card for AI", () => {
    expect(widgetSchema.safeParse({ id: "x", kind: "overdue", size: "m", layout: { x: 0, y: 0, w: 6, h: 8 } }).success).toBe(true);
    const laid = withLayout([w("a", "overdue", "m", { x: 0, y: 0, w: 6, h: 8 }), w("b", "throughput", "m")]);
    expect(laid[1].layout).toMatchObject({ x: 6, w: 6 });
    expect(laid.every((x) => x.layout && !("h" in x.layout))).toBe(true);
  });
});

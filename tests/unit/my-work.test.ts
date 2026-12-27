import { describe, expect, it } from "vitest";
import { applyView, DEFAULT_VIEW, dueBucket, filterCount, groupRows, readView, type MyWorkRow } from "@/lib/shared/my-work";
import { defaultMyWork, DASHBOARD_KINDS, isPageCard, MY_WORK_KINDS, myWorkSchema, WIDGETS } from "@/lib/shared/dashboard-widgets";

const TODAY = "2026-12-26";
const WEEK_END = "2027-01-02";
const P1 = "00000000-0000-4000-8000-000000000001";
const P2 = "00000000-0000-4000-8000-000000000002";

function row(o: Partial<MyWorkRow> & { key: string }): MyWorkRow {
  return {
    id: o.key, title: o.key, project_id: P1, project_key: "A", project_name: "Alpha",
    priority: "medium", status_category: "todo", due_date: null, is_blocked: false,
    updated_at: "2026-12-01T00:00:00Z", created_at: "2026-11-01T00:00:00Z", ...o,
  };
}

const rows = [
  row({ key: "A-1", due_date: "2026-12-20", priority: "low" }),
  row({ key: "A-2", due_date: TODAY, priority: "urgent", status_category: "in_progress" }),
  row({ key: "A-3", due_date: "2026-12-30", is_blocked: true }),
  row({ key: "B-1", project_id: P2, project_key: "B", project_name: "Beta", due_date: "2027-02-01", priority: "high", title: "Login page" }),
  row({ key: "B-2", project_id: P2, project_key: "B", project_name: "Beta", status_category: "done", updated_at: "2026-12-25T00:00:00Z" }),
];

describe("my work views", () => {
  it("puts due dates in the right bucket", () => {
    expect(dueBucket(null, TODAY, WEEK_END)).toBe("none");
    expect(dueBucket("2026-12-25", TODAY, WEEK_END)).toBe("overdue");
    expect(dueBucket(TODAY, TODAY, WEEK_END)).toBe("today");
    expect(dueBucket(WEEK_END, TODAY, WEEK_END)).toBe("week");
    expect(dueBucket("2027-01-03", TODAY, WEEK_END)).toBe("later");
  });

  it("reads saved views and falls back to defaults on anything broken", () => {
    expect(readView(undefined)).toEqual(DEFAULT_VIEW);
    expect(readView({ group: "nonsense" })).toEqual(DEFAULT_VIEW);
    expect(readView({ group: "project", priorities: ["high"] })).toMatchObject({ group: "project", priorities: ["high"], scope: "assigned" });
    expect(filterCount(readView({ priorities: ["high", "urgent"], blocked: true }))).toBe(2);
  });

  it("filters by project, priority, status, due and blocked, and searches", () => {
    const v = (o: object) => readView(o);
    expect(applyView(rows, v({ projects: [P2] }), "", TODAY, WEEK_END).map((r) => r.key)).toEqual(["B-1", "B-2"]);
    expect(applyView(rows, v({ priorities: ["urgent", "high"] }), "", TODAY, WEEK_END).map((r) => r.key)).toEqual(["A-2", "B-1"]);
    expect(applyView(rows, v({ categories: ["in_progress"] }), "", TODAY, WEEK_END).map((r) => r.key)).toEqual(["A-2"]);
    expect(applyView(rows, v({ due: ["overdue", "today"] }), "", TODAY, WEEK_END).map((r) => r.key)).toEqual(["A-1", "A-2"]);
    expect(applyView(rows, v({ blocked: true }), "", TODAY, WEEK_END).map((r) => r.key)).toEqual(["A-3"]);
    expect(applyView(rows, DEFAULT_VIEW, "beta login", TODAY, WEEK_END).map((r) => r.key)).toEqual(["B-1"]);
  });

  it("sorts by due date, priority, last updated and newest", () => {
    const keys = (sort: string) => applyView(rows, readView({ sort }), "", TODAY, WEEK_END).map((r) => r.key);
    expect(keys("due")).toEqual(["A-1", "A-2", "A-3", "B-1", "B-2"]);
    expect(keys("priority").slice(0, 2)).toEqual(["A-2", "B-1"]);
    expect(keys("updated")[0]).toBe("B-2");
  });

  it("groups in a sensible order", () => {
    const sorted = applyView(rows, DEFAULT_VIEW, "", TODAY, WEEK_END);
    expect(groupRows(sorted, "due", TODAY, WEEK_END).map((g) => g.label)).toEqual(["Overdue", "Due today", "This week", "Later", "Done"]);
    expect(groupRows(sorted, "status", TODAY, WEEK_END).map((g) => g.label)).toEqual(["In progress", "To do", "Done"]);
    expect(groupRows(sorted, "priority", TODAY, WEEK_END).map((g) => g.key)).toEqual(["urgent", "high", "medium", "low"]);
    expect(groupRows(sorted, "project", TODAY, WEEK_END).map((g) => g.label)).toEqual(["Alpha", "Beta"]);
    expect(groupRows(sorted, "none", TODAY, WEEK_END)).toHaveLength(1);
  });
});

describe("my work cards", () => {
  it("are page cards that dashboards can't use", () => {
    for (const k of ["mw_counts", "mw_tickets", "mw_inbox", "mw_upcoming", "mw_sprints", "mw_week"]) {
      expect(isPageCard(k)).toBe(true);
      expect(DASHBOARD_KINDS).not.toContain(k);
      expect(MY_WORK_KINDS).toContain(k);
    }
  });

  it("has a valid default layout with sizes each card allows", () => {
    const d = defaultMyWork();
    expect(myWorkSchema.safeParse(d).success).toBe(true);
    for (const w of d) expect(WIDGETS.find((x) => x.kind === w.kind)?.sizes).toContain(w.size);
  });

  it("keeps a ticket list's options and refuses broken ones", () => {
    const d = defaultMyWork();
    const list = d.find((w) => w.kind === "mw_tickets")!;
    expect(myWorkSchema.safeParse(d.map((w) => (w === list ? { ...w, options: { group: "priority", priorities: ["high"] } } : w))).success).toBe(true);
    expect(myWorkSchema.safeParse(d.map((w) => (w === list ? { ...w, options: { group: "nope" } } : w))).success).toBe(false);
  });
});

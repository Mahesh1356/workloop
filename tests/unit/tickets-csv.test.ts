import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/shared/analytics-csv";
import { listTable, myWorkTable, type CsvTicket } from "@/lib/shared/tickets-csv";

const t: CsvTicket = {
  key: "WL-7", title: "=SUM(A1) login fix", project_key: "WL", project_name: "Workloop", type_id: "ty", status_id: "st",
  status_category: "in_progress", priority: "high", priority_id: "p1", assignee_id: "u1", label_ids: ["l1", "l2"],
  story_points: 3, sprint_id: "s1", milestone_id: null, due_date: "2026-12-30", is_blocked: true, children: 4, children_done: 1,
  created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-20T08:00:00Z", completed_at: null,
};
const names = {
  type: () => "Bug", status: () => "Doing", priority: (id: string | null | undefined) => (id === "p1" ? "P1 – Critical" : undefined),
  person: () => "Priya Raman", label: (id: string) => ({ l1: "web", l2: "auth" })[id], sprint: () => "Sprint 4", milestone: () => undefined,
};

describe("tickets CSV (WL-33)", () => {
  it("a List view export has key, type, title, the shown columns in list order, and Blocked", () => {
    const tb = listTable([t], ["due", "status", "labels", "subtasks"], names);
    expect(tb.head).toEqual(["Key", "Type", "Title", "Status", "Labels", "Due date", "Sub-tasks done", "Blocked"]);
    expect(tb.rows[0]).toEqual(["WL-7", "Bug", "=SUM(A1) login fix", "Doing", "web; auth", "2026-12-30", "1/4", "Yes"]);
  });

  it("uses the project's priority name, and falls back to the level", () => {
    expect(listTable([t], ["priority"], names).rows[0][3]).toBe("P1 – Critical");
    expect(listTable([{ ...t, priority_id: null }], ["priority"], names).rows[0][3]).toBe("High");
  });

  it("exports the reporter after the assignee when the Reporter column is visible", () => {
    const rows = [{ ...t, reporter_id: "u2" }, { ...t, reporter_id: "former" }, t];
    const lookup = { ...names, person: (id: string | null) => (id === "u2" ? "Sam Patel" : id === "u1" ? "Priya Raman" : undefined) };
    const table = listTable(rows, ["reporter", "assignee"], lookup);
    expect(table.head.slice(3, 5)).toEqual(["Assignee", "Reporter"]);
    expect(table.rows.map((row) => row.slice(3, 5))).toEqual([["Priya Raman", "Sam Patel"], ["Priya Raman", "Unknown"], ["Priya Raman", null]]);
    expect(listTable(rows, ["assignee"], lookup).head).not.toContain("Reporter");
  });

  it("guards formulas in the file", () => {
    expect(toCsv(listTable([t], [], names))).toContain("'=SUM(A1) login fix");
  });

  it("a My work export puts the project first and shows the done date", () => {
    const tb = myWorkTable([{ ...t, status_category: "done", completed_at: "2026-12-24T09:00:00Z" }], names);
    expect(tb.head[1]).toBe("Project");
    expect(tb.rows[0]).toEqual(["WL-7", "Workloop", "=SUM(A1) login fix", "Done", "P1 – Critical", "2026-12-30", "Yes", "2026-12-01", "2026-12-20", "2026-12-24"]);
  });
});

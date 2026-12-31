import { describe, expect, it } from "vitest";
import { DEFAULT_COLUMNS, boardColumns, columnOf, projectsWql, targetStatus, unmappedStatuses, type StatusLite } from "@/lib/shared/combined-board";

const S = (id: string, project_id: string, name: string, category: StatusLite["category"], position: number): StatusLite => ({
  id,
  project_id,
  name,
  category,
  position,
});
const statuses = [
  S("a1", "A", "Backlog", "todo", 0),
  S("a2", "A", "Selected", "todo", 1),
  S("a3", "A", "Doing", "in_progress", 2),
  S("a4", "A", "In review", "in_progress", 3),
  S("a5", "A", "Done", "done", 4),
  S("b1", "B", "Open", "todo", 0),
  S("b2", "B", "Review", "in_progress", 1),
  S("b3", "B", "Closed", "done", 2),
];

describe("combined board columns (WL-26)", () => {
  it("defaults to the three status types", () => {
    expect(boardColumns(null)).toEqual(DEFAULT_COLUMNS);
    expect(boardColumns([])).toEqual(DEFAULT_COLUMNS);
    expect(columnOf(statuses[3]!, DEFAULT_COLUMNS)).toBe("in_progress");
    expect(columnOf(statuses[7]!, DEFAULT_COLUMNS)).toBe("done");
  });

  it("drops a card on its own project's first status of that type", () => {
    const todo = DEFAULT_COLUMNS[0]!;
    const doing = DEFAULT_COLUMNS[1]!;
    expect(targetStatus(todo, "A", statuses)?.id).toBe("a1");
    expect(targetStatus(doing, "A", statuses)?.id).toBe("a3");
    expect(targetStatus(doing, "B", statuses)?.id).toBe("b2");
    // A project with no status of that type gets nothing.
    expect(targetStatus(doing, "C", statuses)).toBeNull();
  });

  it("custom columns group status names from several projects, ignoring case", () => {
    const cols = boardColumns([
      { name: "Ready", statuses: ["selected", "Open"] },
      { name: "Review", statuses: ["In review", "REVIEW"] },
      { name: "Finished", statuses: ["Done", "Closed"] },
    ]);
    expect(cols.map((c) => c.id)).toEqual(["c0", "c1", "c2"]);
    expect(columnOf(statuses[3]!, cols)).toBe("c1");
    expect(columnOf(statuses[6]!, cols)).toBe("c1");
    expect(columnOf(statuses[0]!, cols)).toBeNull();
    expect(targetStatus(cols[1]!, "B", statuses)?.id).toBe("b2");
    expect(targetStatus(cols[0]!, "A", statuses)?.id).toBe("a2");
    expect(unmappedStatuses(cols, statuses)).toEqual(["Backlog", "Doing"]);
    expect(unmappedStatuses(DEFAULT_COLUMNS, statuses)).toEqual([]);
  });

  it("builds a starting query from project keys", () => {
    expect(projectsWql(["web", "APP", "web", " "])).toBe("project IN (WEB, APP)");
    expect(projectsWql([])).toBe("");
  });
});

describe("board project tags", () => {
  it("reads project keys from the query", async () => {
    const { boardProjectKeys } = await import("@/lib/shared/combined-board");
    expect(boardProjectKeys("project IN (web, APP) AND assignee = me()")).toEqual(["WEB", "APP"]);
    expect(boardProjectKeys("project = WEB OR project = OPS")).toEqual(["WEB", "OPS"]);
    expect(boardProjectKeys("NOT project = WEB")).toEqual([]);
    expect(boardProjectKeys("")).toEqual([]);
    expect(boardProjectKeys("project IN (")).toEqual([]);
  });
});

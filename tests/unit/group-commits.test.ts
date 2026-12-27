import { describe, expect, it } from "vitest";
import { groupCommitsByDay } from "@/components/integrations/group-commits";
import type { GitRef } from "@/components/integrations/types";

const c = (id: string, created_at: string): GitRef => ({
  id, kind: "commit", number: null, sha: id.padEnd(40, "0"), title: id, url: null, state: null,
  author: null, branch: null, repo: "acme/web", created_at, updated_at: created_at,
});

describe("groupCommitsByDay", () => {
  it("groups by day, newest first, with Today and Yesterday", () => {
    const now = new Date(2026, 11, 26, 15, 0);
    const groups = groupCommitsByDay(
      [c("a", new Date(2026, 11, 24, 9).toISOString()), c("b", new Date(2026, 11, 26, 10).toISOString()), c("c", new Date(2026, 11, 25, 18).toISOString()), c("d", new Date(2026, 11, 26, 12).toISOString())],
      now,
    );
    expect(groups.map(([label, list]) => [label, list.map((x) => x.id)])).toEqual([
      ["Today", ["d", "b"]],
      ["Yesterday", ["c"]],
      ["Thu 24 Dec", ["a"]],
    ]);
  });

  it("adds the year for commits from another year", () => {
    const [[label]] = groupCommitsByDay([c("a", new Date(2025, 0, 3, 9).toISOString())], new Date(2026, 11, 26));
    expect(label).toBe("Fri 3 Jan 2025");
  });
});

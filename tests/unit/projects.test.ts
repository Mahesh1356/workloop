import { describe, expect, it } from "vitest";
import { parsePointScale } from "@/components/projects/constants";
import { describeActivity, makeLookup } from "@/components/projects/activity";
import type { ActivityRow, ProjectDetail } from "@/components/projects/hooks";
import { suggestKey } from "@/lib/shared/schemas";

describe("parsePointScale", () => {
  it("parses, sorts and validates", () => {
    expect(parsePointScale("8, 1 2,3")).toEqual([1, 2, 3, 8]);
    expect(parsePointScale("")).toBeNull();
    expect(parsePointScale("1, 1")).toBeNull();
    expect(parsePointScale("1, x")).toBeNull();
    expect(parsePointScale("1.5")).toBeNull();
  });
});

describe("suggestKey", () => {
  it("suggests initials or the first letters", () => {
    expect(suggestKey("Mobile app")).toBe("MA");
    expect(suggestKey("Website")).toBe("WEB");
  });
});

describe("describeActivity", () => {
  const detail = {
    project: { key: "WL" },
    statuses: [{ id: "s-done", name: "Done" }],
    types: [],
  } as unknown as ProjectDetail;
  const l = makeLookup(detail, [{ user_id: "u1", display_name: "Sam Lee" }]);
  const row = (over: Partial<ActivityRow>): ActivityRow => ({
    id: "a", action: "update", entity_type: "work_items", entity_id: "i", work_item_id: "i", summary: null, before: null, after: null,
    created_at: new Date().toISOString(), actor_id: "u1", actor_name: "Sam Lee", actor_avatar: null, item_number: 12, item_title: "Fix login", ...over,
  });

  it("describes ticket changes with the item key", () => {
    expect(describeActivity(row({ action: "insert" }), l)).toEqual({ text: "created", itemKey: "WL-12", itemTitle: "Fix login" });
    expect(describeActivity(row({ summary: "status_id", after: { status_id: "s-done" } }), l).text).toBe("moved to Done");
    expect(describeActivity(row({ summary: "assignee_id", after: { assignee_id: "u1" } }), l).text).toBe("assigned Sam Lee to");
  });

  it("describes project and config changes", () => {
    expect(describeActivity(row({ entity_type: "projects", summary: "key", before: { key: "OLD" }, after: { key: "WL" }, item_number: null }), l).text).toBe("changed the key from OLD to WL");
    expect(describeActivity(row({ entity_type: "statuses", action: "insert", after: { name: "QA" }, item_number: null }), l).text).toBe("added status “QA”");
    expect(describeActivity(row({ entity_type: "project_members", action: "insert", after: { user_id: "u1", role: "admin" }, item_number: null }), l).text).toBe("added Sam Lee as admin");
  });
});

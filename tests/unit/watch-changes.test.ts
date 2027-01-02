import { describe, expect, it } from "vitest";
import { notificationHeadline, notificationVerb, watchedVerb } from "@/lib/shared/notification-prefs";
import { pushPayload } from "@/lib/server/push";

describe("what watchers are told (WL-8)", () => {
  it("says which part of the ticket changed", () => {
    expect(watchedVerb(["title"])).toBe("changed the title of");
    expect(watchedVerb(["description"])).toBe("edited the description of");
    expect(watchedVerb(["status"])).toBe("changed the status of");
    expect(watchedVerb(["title", "status"])).toBe("changed the title and status of");
    expect(watchedVerb(["title", "description", "status"])).toBe("changed the title, description and status of");
  });

  it("deleting or restoring wins over other changes", () => {
    expect(watchedVerb(["title", "deleted"])).toBe("deleted");
    expect(watchedVerb(["restored"])).toBe("restored");
  });

  it("old notices without changes still read", () => {
    expect(watchedVerb(undefined)).toBe("updated");
    expect(watchedVerb([])).toBe("updated");
    expect(notificationVerb("watched_changed")).toBe("updated");
  });

  it("leaves other kinds alone", () => {
    expect(notificationVerb("assigned")).toBe("assigned you");
    expect(notificationVerb("mentioned", ["title"])).toBe("mentioned you in");
    expect(notificationVerb("commented")).toBe("commented on");
  });

  it("pop-ups and push use the same words", () => {
    expect(notificationHeadline("watched_changed", "Priya", ["title"])).toBe("Priya changed the title of");
    const p = pushPayload({
      id: "n1", kind: "watched_changed", title: "WL-2 Login page", entity_type: "work_item", entity_id: "e1",
      actor_name: "Priya", project_key: "WL", item_number: 2, doc_space_id: null, changes: ["description"],
    });
    expect(p.title).toBe("Priya edited the description of");
    expect(p.body).toBe("WL-2 Login page");
    expect(p.url).toBe("/p/WL/items/2");
  });
});

import { describe, expect, it } from "vitest";
import { planDeliveries, pushPayload, type PushRow } from "@/lib/server/push";
import { normalizePrefs, notificationUrl, wantsKind } from "@/lib/shared/notification-prefs";

const sub = (id: string) => ({ id, endpoint: `https://push.example/${id}`, p256dh: "p".repeat(40), auth: "a".repeat(16) });
const row = (o: Partial<PushRow>): PushRow => ({
  id: "n1",
  user_id: "u1",
  kind: "assigned",
  title: "WL-12 Fix login",
  entity_type: "work_item",
  entity_id: "e1",
  created_at: "2026-12-22T10:00:00Z",
  actor_name: "Asha",
  project_key: "WL",
  item_number: 12,
  doc_space_id: null,
  prefs: {},
  subscriptions: [sub("s1")],
  ...o,
});

describe("notification prefs", () => {
  it("missing keys mean on; junk is ignored", () => {
    const all = { assigned: true, mentioned: true, commented: true, watched_changed: true, due_soon: true, approval: true, automation: true };
    expect(normalizePrefs(null)).toEqual({ sounds: true, kinds: all, email: true, emailKinds: all, weekly: true, dueReminder: { on: false, days: 1 } });
    expect(wantsKind({ kinds: { automation: false } }, "automation_failed")).toBe(false);
    expect(normalizePrefs({ sounds: false, kinds: { commented: false, other: false } }).kinds.commented).toBe(false);
    expect(wantsKind({ kinds: { mentioned: false } }, "mentioned")).toBe(false);
    expect(wantsKind({ kinds: { mentioned: false } }, "assigned")).toBe(true);
    expect(wantsKind({}, "something_new")).toBe(true);
  });
  it("links to the ticket, the doc or the inbox", () => {
    expect(notificationUrl({ entity_type: "work_item", entity_id: "x", project_key: "WL", item_number: 3 })).toBe("/p/WL/items/3");
    expect(notificationUrl({ entity_type: "doc", entity_id: "d", doc_space_id: "s" })).toBe("/docs/s/d");
    expect(notificationUrl({ entity_type: "work_item", entity_id: "x" })).toBe("/inbox");
  });
});

describe("push dispatch filter", () => {
  it("builds a payload with headline, ticket title, url and a per-entity tag", () => {
    expect(pushPayload(row({}))).toEqual({ id: "n1", title: "Asha assigned you", body: "WL-12 Fix login", url: "/p/WL/items/12", tag: "work_item:e1" });
    expect(pushPayload(row({ actor_name: null, kind: "mentioned" })).title).toBe("You were mentioned");
  });

  it("one push per notification per browser", () => {
    const d = planDeliveries([row({ subscriptions: [sub("s1"), sub("s2")] })]);
    expect(d.map((x) => x.sub.id)).toEqual(["s1", "s2"]);
  });

  it("respects each person's kind preferences", () => {
    const d = planDeliveries([
      row({ id: "a", kind: "commented", prefs: { kinds: { commented: false } } }),
      row({ id: "b", kind: "assigned", entity_id: "e2", prefs: { kinds: { commented: false } } }),
    ]);
    expect(d.map((x) => x.payload.id)).toEqual(["b"]);
  });

  it("collapses several notifications about one ticket to the newest, per person", () => {
    const d = planDeliveries([
      row({ id: "old", created_at: "2026-12-22T10:00:00Z" }),
      row({ id: "new", kind: "commented", created_at: "2026-12-22T10:01:00Z" }),
      row({ id: "other-person", user_id: "u2", subscriptions: [sub("s9")] }),
    ]);
    expect(d.map((x) => x.payload.id).sort()).toEqual(["new", "other-person"]);
  });

  it("skips malformed subscriptions", () => {
    expect(planDeliveries([row({ subscriptions: [{ id: "x" }, null, "junk"] })])).toEqual([]);
    expect(planDeliveries([row({ subscriptions: null })])).toEqual([]);
  });
});

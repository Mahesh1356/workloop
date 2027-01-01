import { describe, expect, it } from "vitest";
import { itemLabel, meetingsNow, meetingsOn, monthGrid, peopleIn, plusDays, weekStart, type Meeting } from "@/lib/shared/meetings";
import { notificationHeadline, notificationUrl, notificationVerb } from "@/lib/shared/notification-prefs";
import { digestAction, digestSubject } from "@/lib/server/email/digest-email";

const m = (id: string, from: Date, minutes: number): Meeting => ({
  id, title: id, starts_at: from.toISOString(), ends_at: new Date(from.getTime() + minutes * 60_000).toISOString(),
  provider: "google", organizer_id: "o", attendee_ids: ["a"], cancelled_at: null, in_it: false, join_url: null, description: null,
});

describe("meetings", () => {
  it("weeks start on Monday, also on a Sunday and across a year end", () => {
    expect(weekStart(new Date(2027, 0, 3, 15))).toEqual(new Date(2026, 11, 28));
    expect(weekStart(new Date(2026, 11, 28))).toEqual(new Date(2026, 11, 28));
  });

  it("a meeting past midnight shows on both days, one that ends at midnight only on the first", () => {
    const day = new Date(2026, 11, 30);
    const late = m("late", new Date(2026, 11, 30, 23, 30), 60);
    const ends = m("ends", new Date(2026, 11, 30, 23), 60);
    expect(meetingsOn([late, ends], day).map((x) => x.id)).toEqual(["late", "ends"]);
    expect(meetingsOn([late, ends], plusDays(day, 1)).map((x) => x.id)).toEqual(["late"]);
  });

  it("knows what is going on now, and lists the organizer first and once", () => {
    const start = new Date(2026, 11, 30, 10);
    const list = [m("x", start, 30)];
    expect(meetingsNow(list, start)).toHaveLength(1);
    expect(meetingsNow(list, new Date(2026, 11, 30, 10, 30))).toHaveLength(0);
    expect(peopleIn({ organizer_id: "o", attendee_ids: ["a", "o"] })).toEqual(["o", "a"]);
  });

  it("a month view shows whole weeks from Monday, and no extra week", () => {
    const jan = monthGrid(new Date(2027, 0, 15));
    expect(jan[0]).toEqual(new Date(2026, 11, 28));
    expect(jan.at(-1)).toEqual(new Date(2027, 0, 31));
    expect(jan).toHaveLength(35);
    const feb = monthGrid(new Date(2027, 1, 1)); // Feb 2027 starts on a Monday
    expect(feb[0]).toEqual(new Date(2027, 1, 1));
    expect(feb.length % 7).toBe(0);
    expect(monthGrid(new Date(2026, 7, 1))).toHaveLength(42); // Aug 2026 spans six weeks
  });

  it("whole-day items keep their dates in every time zone", () => {
    const away = { starts_at: "2027-01-05T00:00:00.000Z", ends_at: "2027-01-07T00:00:00.000Z", all_day: true };
    expect(meetingsOn([away], new Date(2027, 0, 4))).toHaveLength(0);
    expect(meetingsOn([away], new Date(2027, 0, 5))).toHaveLength(1);
    expect(meetingsOn([away], new Date(2027, 0, 6))).toHaveLength(1);
    expect(meetingsOn([away], new Date(2027, 0, 7))).toHaveLength(0);
  });

  it("people outside a meeting see Meeting or Out of office", () => {
    expect(itemLabel({ kind: "meeting", title: null })).toBe("Meeting");
    expect(itemLabel({ kind: "out_of_office", title: null })).toBe("Out of office");
    expect(itemLabel({ kind: "meeting", title: "Standup" })).toBe("Standup");
  });

  it("notifications say invited or cancelled and open the meeting", () => {
    expect(notificationVerb("meeting", ["invited"])).toBe("invited you to");
    expect(notificationHeadline("meeting", "Asha", ["cancelled"])).toBe("Asha cancelled a meeting");
    expect(notificationHeadline("meeting", null, ["invited"])).toBe("You were invited to a meeting");
    expect(notificationUrl({ entity_type: "meeting", entity_id: "m1" })).toBe("/calendar?meeting=m1");
    const item = { id: "n", kind: "meeting", title: "Design review · Wed 30 Dec, 10:00", entity_type: "meeting", entity_id: "m1", created_at: "", actor_name: "Asha", project_key: null, item_number: null, doc_space_id: null, changes: ["invited"] };
    expect(digestAction(item)).toBe("Asha invited you to a meeting");
    expect(digestSubject([item])).toBe("Asha invited you to Design review · Wed 30 Dec, 10:00");
  });
});

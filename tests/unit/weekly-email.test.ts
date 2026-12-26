import { describe, expect, it } from "vitest";
import { weeklyEmail, weeklySubject, type WeeklyHighlights } from "@/lib/server/email/weekly-email";

const links = { page: "https://w.example/unsubscribe?u=1&t=x", oneClick: "https://w.example/api/v1/email/unsubscribe?u=1&t=x" };
const h: WeeklyHighlights = {
  from: "2026-12-14",
  to: "2026-12-20",
  totals: { created: 14, done: 3, done_prev: 11, open: 135, overdue: 31, avg_cycle_days: 22.6 },
  projects: [{ project: { key: "MOBI", name: "Mobile <App>" }, health: "slipping", reason: "Release 3.0 finishes around Feb 5 (target Jan 8).", overdue: 5 }],
  overdue: [{ key: "DATA-6", title: "Add owner", project_key: "DATA", number: 6, days_overdue: 138, assignee_name: "Mei Lin" }],
};

describe("weekly summary email (WL-22)", () => {
  it("puts last week's numbers in the subject", () => {
    expect(weeklySubject(h)).toBe("Your week in Workloop: 3 done, 14 new, 31 overdue");
  });

  it("lists slipping projects and overdue tickets with links, and says how to turn it off", () => {
    const m = weeklyEmail({ to: "lead@example.com", name: "Grace", h, base: "https://w.example", links });
    expect(m.text).toContain("Hi Grace");
    expect(m.text).toContain("Dec 14 to Dec 20");
    expect(m.text).toContain("Done: 3 (8 fewer than the week before)");
    expect(m.text).toContain("https://w.example/p/MOBI");
    expect(m.text).toContain("https://w.example/p/DATA/items/6");
    expect(m.text).toContain("Turn off the weekly summary: https://w.example/settings/notifications");
    expect(m.html).toContain("Slipping");
    expect(m.html).toContain("Mobile &lt;App&gt;");
    expect(m.html).not.toContain("Mobile <App>");
    expect(m.headers?.["List-Unsubscribe"]).toBe(`<${links.oneClick}>`);
  });

  it("says so when nothing is slipping", () => {
    const m = weeklyEmail({ to: "a@example.com", name: null, h: { ...h, projects: [], overdue: [] }, base: "https://w.example", links });
    expect(m.text).toContain("No projects are slipping or at risk.");
    expect(m.text).not.toContain("Oldest overdue");
  });
});

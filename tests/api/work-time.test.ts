import { beforeAll, describe, expect, it } from "vitest";
import { admin, type TestUser } from "../helpers/users";
import { addItem, makeProject, user, type Fixture } from "./integrations-fixtures";

/**
 * WL-24: automatic time tracking from the status history. Only time in progress (In progress,
 * In review) counts, and only 9:00–17:00 on weekdays in the assignee's time zone, skipping time off.
 */
describe("automatic work time", () => {
  let lead: TestUser, dev: TestUser, outsider: TestUser;
  let P: Fixture;

  /** A ticket with a made-up status history: [category key, ISO time] in order. */
  const ticketWith = async (steps: [keyof Fixture["statuses"], string][], fields: Record<string, unknown> = {}) => {
    const last = steps[steps.length - 1][0];
    const item = await addItem(P, lead.id, { assignee_id: dev.id, status_id: P.statuses[last], ...fields });
    await admin.from("work_item_events").delete().eq("work_item_id", item.id);
    const cat = { todo: "todo", progress: "in_progress", review: "in_progress", done: "done" } as const;
    const ins = await admin.from("work_item_events").insert(
      steps.map(([k, at]) => ({ work_item_id: item.id, kind: "status", to_id: P.statuses[k], to_category: cat[k], at })),
    );
    expect(ins.error).toBeNull();
    return item;
  };

  beforeAll(async () => {
    lead = await user("owner", "wt-lead");
    dev = await user("member", "wt-dev");
    outsider = await user("member", "wt-outsider");
    P = await makeProject(lead.id, [{ user_id: lead.id, role: "admin" }, { user_id: dev.id, role: "member" }], "WT");
    await admin.from("profiles").update({ time_zone: "UTC" }).eq("user_id", dev.id);
  });

  it("counts working hours in progress and review, not nights or weekends", async () => {
    // Fri 25 Dec 16:00 → Mon 28 Dec 10:00 in progress (1h + 1h), review Mon 10:00–12:30 (2h 30m), then done.
    const item = await ticketWith(
      [["todo", "2026-12-24T08:00:00Z"], ["progress", "2026-12-25T16:00:00Z"], ["review", "2026-12-28T10:00:00Z"], ["done", "2026-12-28T12:30:00Z"]],
      { estimate_hours: 4 },
    );
    const r = await dev.api.get(`/items/${item.id}/work-time`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ minutes: 270, in_progress: false, time_zone: "UTC", estimate_hours: 4 });
    expect(r.body.started_at).toContain("2026-12-25");
    expect(r.body.done_at).toContain("2026-12-28");
  });

  it("uses the assignee's time zone and skips their time off", async () => {
    await admin.from("profiles").update({ time_zone: "Asia/Kolkata" }).eq("user_id", dev.id);
    // Mon 21 Dec 09:00–17:00 India time is 03:30–11:30 UTC: a full day.
    const item = await ticketWith([["progress", "2026-12-21T03:30:00Z"], ["done", "2026-12-21T11:30:00Z"]]);
    expect((await dev.api.get(`/items/${item.id}/work-time`)).body.minutes).toBe(480);

    const off = await admin.from("time_off").insert({ user_id: dev.id, starts_on: "2026-12-21", ends_on: "2026-12-21" }).select("id").single();
    expect((await dev.api.get(`/items/${item.id}/work-time`)).body.minutes).toBe(0);
    await admin.from("time_off").delete().eq("id", off.data!.id);
    await admin.from("profiles").update({ time_zone: "UTC" }).eq("user_id", dev.id);
  });

  it("a ticket never started has no time; people without access get not found", async () => {
    const item = await ticketWith([["todo", "2026-12-21T09:00:00Z"]]);
    const r = await dev.api.get(`/items/${item.id}/work-time`);
    expect(r.body).toMatchObject({ minutes: 0, started_at: null, done_at: null });
    expect((await outsider.api.get(`/items/${item.id}/work-time`)).status).toBe(404);
  });
});

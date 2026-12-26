/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, describe, expect, it } from "vitest";
import type { TestUser } from "../helpers/users";
import { addItem, makeProject, user, type Fixture } from "./integrations-fixtures";

/** WL-24: basic time tracking. Members log time; you change your own logs; project admins fix any. */
describe("time logs", () => {
  let lead: TestUser, dev: TestUser, dev2: TestUser, viewer: TestUser;
  let P: Fixture;
  let item: { id: string; number: number };

  beforeAll(async () => {
    lead = await user("owner", "time-lead");
    dev = await user("member", "time-dev");
    dev2 = await user("member", "time-dev2");
    viewer = await user("member", "time-viewer");
    P = await makeProject(lead.id, [
      { user_id: lead.id, role: "admin" },
      { user_id: dev.id, role: "member" },
      { user_id: dev2.id, role: "member" },
      { user_id: viewer.id, role: "viewer" },
    ], "T");
    item = await addItem(P, dev.id, { estimate_hours: 4 });
  });

  it("a member logs time; the list adds it up against the estimate", async () => {
    const a = await dev.api.post(`/items/${item.id}/worklogs`, { minutes: 90, spent_on: "2026-12-20", note: "Login form" });
    expect(a.status).toBe(201);
    expect(a.body.worklog).toMatchObject({ minutes: 90, spent_on: "2026-12-20", note: "Login form", user_id: dev.id });
    expect(a.body.worklog.user.display_name).toBeTruthy();
    const b = await dev2.api.post(`/items/${item.id}/worklogs`, { minutes: 30 });
    expect(b.status).toBe(201);

    const list = await viewer.api.get(`/items/${item.id}/worklogs`);
    expect(list.status).toBe(200);
    expect(list.body.total_minutes).toBe(120);
    expect(Number(list.body.estimate_hours)).toBe(4);
    expect(list.body.by_person).toEqual([{ user_id: dev.id, minutes: 90 }, { user_id: dev2.id, minutes: 30 }]);
    expect(list.body.items[0].user_id).toBe(dev2.id); // newest day first
  });

  it("a viewer can see logs but not log time", async () => {
    const r = await viewer.api.post(`/items/${item.id}/worklogs`, { minutes: 15 });
    expect(r.status).toBe(403);
  });

  it("refuses bad times", async () => {
    for (const minutes of [0, -5, 14401, 1.5]) {
      const r = await dev.api.post(`/items/${item.id}/worklogs`, { minutes });
      expect(r.status).toBe(400);
    }
    const bad = await dev.api.post(`/items/${item.id}/worklogs`, { minutes: 10, spent_on: "20-12-2026" });
    expect(bad.status).toBe(400);
  });

  it("you change and remove your own logs; another member can't; a project admin can", async () => {
    const list = await dev.api.get(`/items/${item.id}/worklogs`);
    const mine = list.body.items.find((l: any) => l.user_id === dev.id);

    const other = await dev2.api.patch(`/worklogs/${mine.id}`, { version: mine.version, minutes: 5 });
    expect(other.status).toBe(403);
    expect((await dev2.api.del(`/worklogs/${mine.id}`)).status).toBe(403);

    const own = await dev.api.patch(`/worklogs/${mine.id}`, { version: mine.version, minutes: 120, note: "" });
    expect(own.status).toBe(200);
    expect(own.body.worklog).toMatchObject({ minutes: 120, note: null, version: mine.version + 1 });

    const stale = await dev.api.patch(`/worklogs/${mine.id}`, { version: mine.version, minutes: 60 });
    expect(stale.status).toBe(409);

    const fix = await lead.api.patch(`/worklogs/${mine.id}`, { version: mine.version + 1, minutes: 100 });
    expect(fix.status).toBe(200);
    expect((await lead.api.del(`/worklogs/${mine.id}`)).status).toBe(200);
    expect((await dev.api.del(`/worklogs/${mine.id}`)).status).toBe(404);

    const after = await dev.api.get(`/items/${item.id}/worklogs`);
    expect(after.body.total_minutes).toBe(30);
  });
});

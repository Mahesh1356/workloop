import { beforeAll, describe, expect, it } from "vitest";
import { uniqueKey, type TestUser } from "../helpers/users";
import { user } from "./integrations-fixtures";

/** Workload: hours estimates, capacity per person per sprint, and time off. */
describe("workload", () => {
  let owner: TestUser;
  let dev: TestUser;
  let viewer: TestUser;
  let guest: TestUser;
  let key: string;
  let otherKey: string;
  let sprint: string;
  let otherSprint: string;

  beforeAll(async () => {
    [owner, dev, viewer, guest] = await Promise.all([user("owner"), user("member", "dev"), user("member", "viewer"), user("guest")]);
    key = uniqueKey("WL");
    otherKey = uniqueKey("WO");
    expect((await owner.api.post("/projects", { key, name: `Workload ${key}`, visibility: "private" })).status).toBe(201);
    expect((await owner.api.post("/projects", { key: otherKey, name: `Other ${otherKey}`, visibility: "private" })).status).toBe(201);
    expect((await owner.api.post(`/projects/${key}/members`, { user_id: dev.id, role: "member" })).status).toBe(201);
    expect((await owner.api.post(`/projects/${key}/members`, { user_id: viewer.id, role: "viewer" })).status).toBe(201);
    sprint = (await owner.api.post(`/projects/${key}/sprints`, { name: "S1", start_date: "2027-03-01", end_date: "2027-03-12" })).body.sprint.id;
    otherSprint = (await owner.api.post(`/projects/${otherKey}/sprints`, { name: "X", start_date: "2027-03-01", end_date: "2027-03-12" })).body.sprint.id;
  });

  it("tickets take an hours estimate in quarter hours", async () => {
    const r = await dev.api.post(`/projects/${key}/items`, { title: "Build it", estimate_hours: 6.5, story_points: 3, assignee_id: dev.id, sprint_id: sprint });
    expect(r.status).toBe(201);
    expect(Number(r.body.item.estimate_hours)).toBe(6.5);
    expect((await dev.api.post(`/projects/${key}/items`, { title: "Odd", estimate_hours: 0.3 })).status).toBe(400);
    const p = await dev.api.patch(`/items/${r.body.item.id}`, { version: r.body.item.version, estimate_hours: 8 });
    expect(p.status).toBe(200);
    const list = await dev.api.get(`/projects/${key}/items`);
    expect(Number(list.body.items.find((i: { id: string }) => i.id === r.body.item.id).estimate_hours)).toBe(8);
  });

  it("project admins set usual and per-sprint capacity", async () => {
    expect((await owner.api.put(`/projects/${key}/capacity`, { user_id: dev.id, points: 13, hours: 40 })).status).toBe(200);
    expect((await owner.api.put(`/projects/${key}/capacity`, { user_id: dev.id, sprint_id: sprint, points: 8, hours: null })).status).toBe(200);
    // Saving again updates the same row.
    expect((await owner.api.put(`/projects/${key}/capacity`, { user_id: dev.id, points: 20, hours: 40 })).status).toBe(200);
    const w = await dev.api.get(`/projects/${key}/workload?from=2027-03-01&to=2027-03-12`);
    expect(w.status).toBe(200);
    const caps = w.body.capacity as { user_id: string; sprint_id: string | null; points: number; hours: number | null }[];
    expect(caps).toHaveLength(2);
    expect(caps.find((c) => !c.sprint_id)).toMatchObject({ points: 20, hours: 40 });
    expect(caps.find((c) => c.sprint_id === sprint)).toMatchObject({ points: 8, hours: null });
    expect(w.body.member_ids).toEqual(expect.arrayContaining([dev.id, viewer.id]));
  });

  it("only people who manage sprints or members can change capacity", async () => {
    const r = await viewer.api.put(`/projects/${key}/capacity`, { user_id: viewer.id, points: 99, hours: null });
    expect(r.status).toBe(403);
    expect((await viewer.api.get(`/projects/${key}/workload?from=2027-03-01&to=2027-03-12`)).body.can_set_capacity).toBe(false);
    expect((await owner.api.get(`/projects/${key}/workload?from=2027-03-01&to=2027-03-12`)).body.can_set_capacity).toBe(true);
  });

  it("refuses a sprint from another project, and clears capacity when both are empty", async () => {
    expect((await owner.api.put(`/projects/${key}/capacity`, { user_id: dev.id, sprint_id: otherSprint, points: 5, hours: null })).status).toBe(400);
    expect((await owner.api.put(`/projects/${key}/capacity`, { user_id: dev.id, sprint_id: sprint, points: null, hours: null })).status).toBe(200);
    const w = await owner.api.get(`/projects/${key}/workload?from=2027-03-01&to=2027-03-12`);
    expect(w.body.capacity).toHaveLength(1);
  });

  it("people add their own time off; only people managers add it for others", async () => {
    const mine = await dev.api.post("/time-off", { starts_on: "2027-03-04", ends_on: "2027-03-05", note: "Holiday" });
    expect(mine.status).toBe(201);
    expect(mine.body.time_off.user_id).toBe(dev.id);
    expect((await dev.api.post("/time-off", { user_id: viewer.id, starts_on: "2027-03-08", ends_on: "2027-03-08" })).status).toBe(403);
    expect((await owner.api.post("/time-off", { user_id: viewer.id, starts_on: "2027-03-08", ends_on: "2027-03-09" })).status).toBe(201);
    expect((await dev.api.post("/time-off", { starts_on: "2027-03-10", ends_on: "2027-03-09" })).status).toBe(400);

    const w = await dev.api.get(`/projects/${key}/workload?from=2027-03-01&to=2027-03-12`);
    const ids = (w.body.time_off as { user_id: string }[]).map((t) => t.user_id);
    expect(ids).toEqual(expect.arrayContaining([dev.id, viewer.id]));
    // Outside the dates asked for, nothing comes back.
    expect((await dev.api.get(`/time-off?from=2027-04-01&to=2027-04-30&user_id=${dev.id}`)).body.time_off).toHaveLength(0);
    // Guests see only their own.
    const g = await guest.api.get("/time-off?from=2027-03-01&to=2027-03-31");
    expect(g.status).toBe(200);
    expect((g.body.time_off as { user_id: string }[]).every((t) => t.user_id === guest.id)).toBe(true);

    // Someone else can't remove it; the person can.
    expect((await viewer.api.del(`/time-off/${mine.body.time_off.id}`)).status).toBe(404);
    expect((await dev.api.del(`/time-off/${mine.body.time_off.id}`)).status).toBe(200);
  });
});

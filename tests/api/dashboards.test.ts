import { beforeAll, describe, expect, it } from "vitest";
import type { TestUser } from "../helpers/users";
import { user } from "./integrations-fixtures";

let owner: TestUser, member: TestUser, guest: TestUser;
type Dash = { id: string; name: string; version: number; filter: { where: { field: string }[] }; widgets: { id: string; kind: string; size: string }[] };

beforeAll(async () => {
  owner = await user("owner");
  member = await user("member");
  guest = await user("guest");
});

describe("my dashboards (WL-19)", () => {
  it("makes a first dashboard with the widgets my role can see", async () => {
    const o = await owner.api.get("/dashboards");
    expect(o.status).toBe(200);
    expect(o.body.dashboards).toHaveLength(1);
    const mine: Dash = o.body.dashboards[0];
    expect(o.body.current_id).toBe(mine.id);
    expect(mine.name).toBe("My dashboard");
    expect(mine.widgets.map((w) => w.kind)).toContain("workload");
    expect(mine.filter.where).toEqual([]);
    // Opening it again doesn't make another.
    expect((await owner.api.get("/dashboards")).body.dashboards).toHaveLength(1);

    // A member who can't see others' numbers starts with their own tickets, and no workload.
    const m: Dash = (await member.api.get("/dashboards")).body.dashboards[0];
    expect(m.widgets.map((w) => w.kind)).not.toContain("workload");
    expect(m.filter.where).toEqual([{ field: "assignee", op: "is", values: ["me"] }]);
    // Each person sees only their own.
    expect((await owner.api.get(`/dashboards/${m.id}`)).status).toBe(404);
    expect((await owner.api.patch(`/dashboards/${m.id}`, { version: m.version, name: "Mine now" })).status).toBe(404);
  });

  it("saves order, sizes and widget filters, with a version check", async () => {
    const d: Dash = (await owner.api.get("/dashboards")).body.dashboards[0];
    const widgets = [
      { id: "o2", kind: "overdue", size: "s", filter: { where: [{ field: "priority", op: "is", values: ["high"] }] } },
      ...d.widgets.reverse(),
    ];
    const saved = await owner.api.patch(`/dashboards/${d.id}`, { version: d.version, widgets, name: "Delivery" });
    expect(saved.status).toBe(200);
    expect(saved.body.dashboard).toMatchObject({ name: "Delivery", version: d.version + 1 });
    expect(saved.body.dashboard.widgets[0]).toMatchObject({ id: "o2", size: "s" });
    // An old version is refused, so two tabs can't overwrite each other.
    expect((await owner.api.patch(`/dashboards/${d.id}`, { version: d.version, name: "Old" })).status).toBe(409);
    // Bad sizes and unknown widgets are refused.
    const v = saved.body.dashboard.version;
    expect((await owner.api.patch(`/dashboards/${d.id}`, { version: v, widgets: [{ id: "t", kind: "throughput", size: "s" }] })).status).toBe(400);
    expect((await owner.api.patch(`/dashboards/${d.id}`, { version: v, widgets: [{ id: "t", kind: "pie", size: "m" }] })).status).toBe(400);
  });

  it("refuses widgets my role can't see", async () => {
    const m: Dash = (await member.api.get("/dashboards")).body.dashboards[0];
    const r = await member.api.patch(`/dashboards/${m.id}`, { version: m.version, widgets: [...m.widgets, { id: "w", kind: "workload", size: "xl" }] });
    expect(r.status).toBe(403);
    expect(r.body.error.message).toContain("Workload");
    expect((await member.api.patch(`/dashboards/${m.id}`, { version: m.version, widgets: m.widgets.slice(0, 1) })).status).toBe(200);
  });

  it("adds, copies, switches and deletes dashboards", async () => {
    const first: Dash = (await owner.api.get("/dashboards")).body.dashboards[0];
    const copy = await owner.api.post("/dashboards", { name: "Copy", copy_from: first.id });
    expect(copy.status).toBe(201);
    expect(copy.body.dashboard.widgets).toEqual(first.widgets);
    // A new one opens straight away and next time.
    expect((await owner.api.get("/dashboards")).body.current_id).toBe(copy.body.dashboard.id);
    expect((await owner.api.put("/dashboards/current", { id: first.id })).status).toBe(200);
    expect((await owner.api.get("/dashboards")).body.current_id).toBe(first.id);
    // Someone else's dashboard can't be opened or copied.
    const m: Dash = (await member.api.get("/dashboards")).body.dashboards[0];
    expect((await owner.api.put("/dashboards/current", { id: m.id })).status).toBe(404);
    expect((await owner.api.post("/dashboards", { name: "x", copy_from: m.id })).status).toBe(404);
    expect((await owner.api.del(`/dashboards/${m.id}`)).status).toBe(404);

    expect((await owner.api.del(`/dashboards/${copy.body.dashboard.id}`)).status).toBe(200);
    const after = await owner.api.get("/dashboards");
    expect(after.body.dashboards.map((d: Dash) => d.id)).toEqual([first.id]);
  });

  it("is only for people who may see the dashboard", async () => {
    expect((await guest.api.get("/dashboards")).status).toBe(403);
    expect((await guest.api.post("/dashboards", { name: "x" })).status).toBe(403);
  });
});

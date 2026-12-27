import { beforeAll, describe, expect, it } from "vitest";
import type { TestUser } from "../helpers/users";
import { user } from "./integrations-fixtures";

let owner: TestUser, member: TestUser, member2: TestUser, guest: TestUser;
type Dash = { id: string; name: string; version: number; filter: { where: { field: string }[] }; widgets: { id: string; kind: string; size: string }[] };

beforeAll(async () => {
  owner = await user("owner");
  member = await user("member");
  member2 = await user("member", "member2");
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

  it("makes only one first dashboard when two tabs open at once", async () => {
    const two = await user("member", "twotabs");
    const [a, b] = await Promise.all([two.api.get("/dashboards"), two.api.get("/dashboards")]);
    expect(a.body.dashboards).toHaveLength(1);
    expect(b.body.dashboards).toHaveLength(1);
    expect(a.body.dashboards[0].id).toBe(b.body.dashboards[0].id);
  });

  it("is only for people who may see the dashboard", async () => {
    expect((await guest.api.get("/dashboards")).status).toBe(403);
    expect((await guest.api.post("/dashboards", { name: "x" })).status).toBe(403);
  });
});

describe("shared dashboards (WL-20)", () => {
  const mineOf = async (u: TestUser) => (await u.api.get("/dashboards")).body;
  const sharedIds = async (u: TestUser) => (await mineOf(u)).shared.map((d: Dash) => d.id);

  it("shares with people, teams or everyone; others open it but can't change it", async () => {
    const made = await owner.api.post("/dashboards", { name: "Team view" });
    const d: Dash = made.body.dashboard;
    expect(await sharedIds(member)).not.toContain(d.id);

    // With a person.
    const s1 = await owner.api.put(`/dashboards/${d.id}/shares`, { people: [member.id] });
    expect(s1.status).toBe(200);
    expect(s1.body.shares).toEqual({ everyone: false, teams: [], people: [member.id] });
    expect(await sharedIds(member)).toContain(d.id);
    expect(await sharedIds(member2)).not.toContain(d.id);
    const seen = (await mineOf(member)).shared.find((x: Dash & { owner: { user_id: string } }) => x.id === d.id);
    expect(seen.owner.user_id).toBe(owner.id);
    // Read-only for them.
    expect((await member.api.patch(`/dashboards/${d.id}`, { version: d.version, name: "Mine now" })).status).not.toBe(200);
    expect((await member.api.del(`/dashboards/${d.id}`)).status).toBe(404);
    expect((await member.api.put(`/dashboards/${d.id}/shares`, { everyone: true })).status).toBe(404);

    // With a team.
    const team = await owner.api.post("/teams", { name: `Dash ${Date.now()}`, user_ids: [member2.id] });
    await owner.api.put(`/dashboards/${d.id}/shares`, { teams: [team.body.team.id] });
    expect(await sharedIds(member2)).toContain(d.id);
    expect(await sharedIds(member)).not.toContain(d.id);

    // With everyone; the owner sees who it's shared with.
    await owner.api.put(`/dashboards/${d.id}/shares`, { everyone: true });
    expect(await sharedIds(member)).toContain(d.id);
    expect((await mineOf(owner)).dashboards.find((x: Dash) => x.id === d.id).shares).toEqual({ everyone: true, teams: [], people: [] });
    // Guests never see dashboards.
    expect((await guest.api.get("/dashboards")).status).toBe(403);
  });

  it("needs Share dashboards for teams or everyone, not for people", async () => {
    const m: Dash = (await mineOf(member)).dashboards[0];
    expect((await member.api.put(`/dashboards/${m.id}/shares`, { everyone: true })).status).toBe(403);
    expect((await member.api.put(`/dashboards/${m.id}/shares`, { people: [member2.id] })).status).toBe(200);
    expect(await sharedIds(member2)).toContain(m.id);
    expect((await member.api.put(`/dashboards/${m.id}/shares`, { people: ["00000000-0000-0000-0000-000000000000"] })).status).toBe(400);
  });

  it("copies a shared dashboard without widgets the copier can't see", async () => {
    const made: Dash = (await owner.api.post("/dashboards", { name: "With workload" })).body.dashboard;
    expect(made.widgets.map((w) => w.kind)).toContain("workload");
    await owner.api.put(`/dashboards/${made.id}/shares`, { people: [member.id] });
    const copy = await member.api.post("/dashboards", { name: "My copy", copy_from: made.id });
    expect(copy.status).toBe(201);
    expect(copy.body.dashboard.widgets.map((w: { kind: string }) => w.kind)).not.toContain("workload");
    expect(copy.body.dashboard.mine).toBe(true);
  });

  it("lets admins pick the dashboard new people start from", async () => {
    const d: Dash = (await owner.api.post("/dashboards", { name: "Company default" })).body.dashboard;
    // Has to be shared with everyone first.
    expect((await owner.api.put("/dashboards/default", { id: d.id })).status).toBe(400);
    await owner.api.put(`/dashboards/${d.id}/shares`, { everyone: true });
    expect((await member.api.put("/dashboards/default", { id: d.id })).status).toBe(403);
    expect((await owner.api.put("/dashboards/default", { id: d.id })).status).toBe(200);

    const fresh = await user("member", "fresh");
    const first: Dash = (await fresh.api.get("/dashboards")).body.dashboards[0];
    expect(first.name).toBe("Company default");
    expect(first.widgets.map((w) => w.kind)).not.toContain("workload");

    // No longer shared with everyone: no longer the default.
    await owner.api.put(`/dashboards/${d.id}/shares`, { everyone: false });
    expect((await mineOf(owner)).dashboards.find((x: Dash) => x.id === d.id).is_default).toBe(false);
    expect((await owner.api.put("/dashboards/default", { id: null })).status).toBe(200);
  });
});

import { beforeAll, describe, expect, it } from "vitest";
import type { TestUser } from "../helpers/users";
import { makeProject, user, type Fixture } from "./integrations-fixtures";

type Priority = { id: string; name: string; level: string; icon: string; color: string; position: number; version: number };

let owner: TestUser;
let member: TestUser;
let f: Fixture;
let g: Fixture;

beforeAll(async () => {
  owner = await user("member", "prio-owner");
  member = await user("member", "prio-member");
  f = await makeProject(owner.id, [{ user_id: owner.id, role: "admin" }, { user_id: member.id, role: "member" }], "PR");
  g = await makeProject(owner.id, [{ user_id: owner.id, role: "admin" }, { user_id: member.id, role: "member" }], "PS");
});

const list = async (key: string) => (await owner.api.get(`/projects/${key}/priorities`)).body.items as Priority[];
// Tickets go through the API (not straight into the table) so the project's ticket numbers stay in step.
const create = async (key: string, fields: Record<string, unknown>) => {
  const r = await owner.api.post(`/projects/${key}/items`, { title: "Priority test", ...fields });
  expect(r.status).toBe(201);
  return r.body.item as { id: string; number: number; version: number };
};
const detail = async (key: string, number: number) => (await owner.api.get(`/projects/${key}/items/${number}`)).body.item;

describe("project priorities", () => {
  it("a new project starts with the standard five, in order", async () => {
    const items = await list(f.key);
    expect(items.map((p) => [p.name, p.level])).toEqual([
      ["Urgent", "urgent"], ["High", "high"], ["Medium", "medium"], ["Low", "low"], ["No priority", "none"],
    ]);
    const detail = (await owner.api.get(`/projects/${f.key}`)).body;
    expect(detail.priorities).toHaveLength(5);
  });

  it("tickets written with a level get the project's priority on that level, and the other way round", async () => {
    const items = await list(f.key);
    const high = items.find((p) => p.level === "high")!;
    const t = await create(f.key, { priority: "high" });
    const row = await detail(f.key, t.number);
    expect(row.priority_id).toBe(high.id);

    const add = await owner.api.post(`/projects/${f.key}/priorities`, { name: "P0 Blocker", level: "urgent", icon: "flame", color: "#ef4444" });
    expect(add.status).toBe(201);
    const p0 = add.body.item as Priority;
    const set = await owner.api.patch(`/items/${t.id}`, { version: row.version, priority_id: p0.id });
    expect(set.status).toBe(200);
    expect(set.body.item.priority).toBe("urgent");
    expect(set.body.item.priority_id).toBe(p0.id);
  });

  it("creating a ticket with a priority_id works, and another project's priority is refused", async () => {
    const low = (await list(f.key)).find((p) => p.level === "low")!;
    const c = await member.api.post(`/projects/${f.key}/items`, { title: "With own priority", priority_id: low.id });
    expect(c.status).toBe(201);
    expect(c.body.item.priority).toBe("low");
    const foreign = (await list(g.key))[0];
    const bad = await member.api.post(`/projects/${f.key}/items`, { title: "Wrong project", priority_id: foreign.id });
    expect(bad.status).toBeGreaterThanOrEqual(400);
  });

  it("only project admins change priorities; the level is fixed; rename, icon and colour save", async () => {
    const p = (await list(f.key)).find((x) => x.name === "Medium")!;
    expect((await member.api.patch(`/projects/${f.key}/priorities/${p.id}`, { version: p.version, name: "Normal" })).status).toBe(403);
    const r = await owner.api.patch(`/projects/${f.key}/priorities/${p.id}`, { version: p.version, name: "Normal", icon: "equal", color: "#3b82f6" });
    expect(r.status).toBe(200);
    expect(r.body.item).toMatchObject({ name: "Normal", icon: "equal", color: "#3b82f6", level: "medium" });
    expect((await owner.api.patch(`/projects/${f.key}/priorities/${p.id}`, { version: r.body.item.version, level: "low" })).status).toBe(400);
  });

  it("reorders, and deleting moves tickets to the chosen priority", async () => {
    const items = await list(f.key);
    const ids = items.map((p) => p.id).reverse();
    expect((await owner.api.post(`/projects/${f.key}/priorities/reorder`, { ids })).status).toBe(200);
    expect((await list(f.key)).map((p) => p.id)).toEqual(ids);

    const p0 = items.find((p) => p.name === "P0 Blocker")!;
    const urgent = items.find((p) => p.name === "Urgent")!;
    const t = await create(f.key, { priority_id: p0.id });
    expect((await owner.api.del(`/projects/${f.key}/priorities/${p0.id}`)).status).toBe(400);
    const d = await owner.api.del(`/projects/${f.key}/priorities/${p0.id}?move_to=${urgent.id}`);
    expect(d.status).toBe(200);
    expect(d.body.moved).toBeGreaterThanOrEqual(1);
    const row = await detail(f.key, t.number);
    expect(row.priority_id).toBe(urgent.id);
  });

  it("lists every priority you can see in one call", async () => {
    const r = await member.api.get("/priorities");
    expect(r.status).toBe(200);
    const mine = (r.body.items as { project_id: string }[]).filter((p) => p.project_id === f.id || p.project_id === g.id);
    expect(mine.length).toBeGreaterThanOrEqual(10);
  });
});

describe("copy labels", () => {
  it("copies another project's labels once, skipping names that already exist", async () => {
    await owner.api.post(`/projects/${g.key}/labels`, { name: "frontend", color: "#3b82f6" });
    await owner.api.post(`/projects/${g.key}/labels`, { name: "customer", color: "#22c55e" });
    await owner.api.post(`/projects/${f.key}/labels`, { name: "Frontend", color: "#64748b" });
    const first = await member.api.post(`/projects/${f.key}/labels/copy`, { from: g.key });
    expect(first.status).toBe(200);
    expect(first.body.copied).toBe(1);
    expect((await member.api.post(`/projects/${f.key}/labels/copy`, { from: g.key })).body.copied).toBe(0);
    expect((await member.api.post(`/projects/${f.key}/labels/copy`, { from: f.key })).status).toBe(400);
  });
});

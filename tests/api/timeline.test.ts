import { beforeAll, describe, expect, it } from "vitest";
import { uniqueKey, type TestUser } from "../helpers/users";
import { user } from "./integrations-fixtures";

/** Timeline: the project's dependency links and saved Timeline views. */
describe("timeline", () => {
  let owner: TestUser;
  let outsider: TestUser;
  let key: string;
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    owner = await user("owner");
    outsider = await user("guest", "outsider");
    key = uniqueKey("TL");
    expect((await owner.api.post("/projects", { key, name: `Timeline ${key}`, visibility: "private" })).status).toBe(201);
    for (const [k, title, start, due] of [["a", "Design", "2027-01-04", "2027-01-08"], ["b", "Build", "2027-01-11", "2027-01-22"], ["c", "Ship", null, null]] as const) {
      const r = await owner.api.post(`/projects/${key}/items`, { title, start_date: start, due_date: due });
      expect(r.status).toBe(201);
      ids[k] = r.body.item.id;
    }
    expect((await owner.api.post(`/items/${ids.a}/links`, { kind: "blocks", target_id: ids.b })).status).toBe(201);
    expect((await owner.api.post(`/items/${ids.c}/links`, { kind: "relates", target_id: ids.b })).status).toBe(201);
    expect((await owner.api.post(`/items/${ids.c}/links`, { kind: "blocked_by", target_id: ids.b })).status).toBe(201);
  });

  it("lists only 'blocks' links, with blocked-by stored the other way round", async () => {
    const r = await owner.api.get(`/projects/${key}/links`);
    expect(r.status).toBe(200);
    const pairs = r.body.links.map((l: { from_id: string; to_id: string; kind: string }) => `${l.from_id}>${l.to_id}:${l.kind}`).sort();
    expect(pairs).toEqual([`${ids.a}>${ids.b}:blocks`, `${ids.b}>${ids.c}:blocks`].sort());
  });

  it("hides links from people who can't see the project", async () => {
    const r = await outsider.api.get(`/projects/${key}/links`);
    expect([403, 404]).toContain(r.status);
  });

  it("drops links to tickets in the trash", async () => {
    expect((await owner.api.del(`/items/${ids.c}`)).status).toBeLessThan(300);
    const r = await owner.api.get(`/projects/${key}/links`);
    expect(r.body.links).toHaveLength(1);
  });

  it("saves a Timeline view with its grouping and zoom", async () => {
    const r = await owner.api.post(`/projects/${key}/views`, { name: "Roadmap", view_type: "timeline", filters: { groupBy: "epic", timeline: { zoom: "month" } }, columns: ["key", "status"] });
    expect(r.status).toBe(201);
    expect(r.body.view.view_type).toBe("timeline");
    const list = await owner.api.get(`/projects/${key}/views`);
    expect(list.body.views.find((v: { id: string }) => v.id === r.body.view.id)?.filters.timeline.zoom).toBe("month");
    expect((await owner.api.post(`/projects/${key}/views`, { name: "Bad", view_type: "gantt", filters: {}, columns: [] })).status).toBe(400);
  });

  it("moving a bar saves both dates", async () => {
    const before = await owner.api.get(`/projects/${key}/items?limit=50`);
    const b = before.body.items.find((i: { id: string }) => i.id === ids.b);
    const r = await owner.api.patch(`/items/${ids.b}`, { version: b.version, start_date: "2027-01-12", due_date: "2027-01-23" });
    expect(r.status).toBe(200);
    expect(r.body.item.start_date).toBe("2027-01-12");
    expect(r.body.item.due_date).toBe("2027-01-23");
  });
});

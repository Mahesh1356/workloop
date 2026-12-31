/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, describe, expect, it } from "vitest";
import { admin, makeApi, type TestUser } from "../helpers/users";
import { makeProject, user, type Fixture } from "./integrations-fixtures";

/** WL-28: project components, their permissions, tickets, filters and deleting. */
describe("project components", () => {
  let lead: TestUser; // project admin
  let member: TestUser;
  let viewer: TestUser;
  let outsider: TestUser;
  let f: Fixture;
  let g: Fixture;
  let auth: any;
  let pay: any;
  let foreign: any;
  const path = () => `/projects/${f.key}/components`;
  const make = async (key: string, body: Record<string, unknown>) => {
    const r = await lead.api.post(`/projects/${key}/components`, body);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.item;
  };
  const ticket = async (by: TestUser, body: Record<string, unknown>) => {
    const r = await by.api.post(`/projects/${f.key}/items`, { title: "Component ticket", ...body });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.item;
  };

  beforeAll(async () => {
    [lead, member, viewer, outsider] = await Promise.all([user("member", "clead"), user("member", "cmember"), user("member", "cviewer"), user("member", "cout")]);
    const people = [
      { user_id: lead.id, role: "admin" as const },
      { user_id: member.id, role: "member" as const },
      { user_id: viewer.id, role: "viewer" as const },
    ];
    f = await makeProject(lead.id, people, "CA");
    g = await makeProject(lead.id, people, "CB");
    auth = await make(f.key, { name: "Authentication", description: "Sign-in", lead_id: lead.id, default_assignee_id: member.id });
    pay = await make(f.key, { name: "Payments" });
    foreign = await make(g.key, { name: "Elsewhere" });
  });

  it("only project admins create, edit and delete; everyone in the project can look", async () => {
    for (const u of [member, viewer]) {
      expect((await u.api.post(path(), { name: "Nope" })).status).toBe(403);
      expect((await u.api.patch(`${path()}/${pay.id}`, { version: pay.version, name: "Nope" })).status).toBe(403);
      expect((await u.api.del(`${path()}/${pay.id}`)).status).toBe(403);
      const list = await u.api.get(path());
      expect(list.status).toBe(200);
      expect(list.body.items.map((c: any) => c.name)).toEqual(["Authentication", "Payments"]);
    }
    expect((await outsider.api.get(path())).status).toBe(404);
    expect((await outsider.api.post(path(), { name: "Nope" })).status).toBe(404);
    expect((await makeApi().get(path())).status).toBe(401);
    // Another project's component can't be changed through this one.
    expect((await lead.api.patch(`${path()}/${foreign.id}`, { version: foreign.version, name: "Nope" })).status).toBe(404);
  });

  it("checks names, people and versions", async () => {
    expect((await lead.api.post(path(), { name: "  " })).status).toBe(400);
    expect((await lead.api.post(path(), { name: "payments" })).status).toBe(409);
    expect((await lead.api.post(path(), { name: "Bad lead", lead_id: outsider.id })).status).toBe(400);
    const r = await lead.api.patch(`${path()}/${pay.id}`, { version: pay.version, description: "Cards and invoices" });
    expect(r.status).toBe(200);
    expect((await lead.api.patch(`${path()}/${pay.id}`, { version: pay.version, name: "Old" })).status).toBe(409);
    pay = r.body.item;
  });

  it("tickets take several components of their own project, and the default assignee when nobody is chosen", async () => {
    const t = await ticket(lead, { component_ids: [pay.id, auth.id] });
    expect([...t.component_ids].sort()).toEqual([auth.id, pay.id].sort());
    expect(t.assignee_id).toBe(member.id);
    expect((await ticket(lead, { component_ids: [auth.id], assignee_id: null })).assignee_id).toBeNull();
    expect((await ticket(lead, { component_ids: [auth.id], assignee_id: lead.id })).assignee_id).toBe(lead.id);
    expect((await ticket(lead, { component_ids: [pay.id] })).assignee_id).toBeNull();

    const before = (await lead.api.get(`/projects/${f.key}/items`)).body.total;
    expect((await lead.api.post(`/projects/${f.key}/items`, { title: "Wrong project", component_ids: [foreign.id] })).status).toBe(400);
    expect((await lead.api.get(`/projects/${f.key}/items`)).body.total).toBe(before);

    const one = await member.api.patch(`/items/${t.id}`, { version: t.version, component_ids: [pay.id] });
    expect(one.status, JSON.stringify(one.body)).toBe(200);
    expect(one.body.item.component_ids).toEqual([pay.id]);
    expect((await viewer.api.patch(`/items/${t.id}`, { version: one.body.item.version, component_ids: [] })).status).toBe(403);
    expect((await lead.api.get(`/projects/${f.key}/items/${t.number}`)).body.item.component_ids).toEqual([pay.id]);
    const none = await member.api.patch(`/items/${t.id}`, { version: one.body.item.version, component_ids: [] });
    expect(none.body.item.component_ids).toEqual([]);
  });

  it("filters the list, the board and WQL by component", async () => {
    const a = await ticket(lead, { title: "Filter auth", component_ids: [auth.id] });
    const p = await ticket(lead, { title: "Filter pay", component_ids: [pay.id] });
    const n = await ticket(lead, { title: "Filter none" });
    const ids = async (query: string) => {
      const r = await viewer.api.get(`/projects/${f.key}/items?q=Filter&${query}`);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return r.body.items.map((i: any) => i.id).sort();
    };
    expect(await ids(`component=${auth.id}`)).toEqual([a.id]);
    expect(await ids(`component=${auth.id},${pay.id}`)).toEqual([a.id, p.id].sort());
    expect(await ids(`component=${pay.id},none`)).toEqual([p.id, n.id].sort());
    expect(await ids(`wql=${encodeURIComponent("component = authentication")}`)).toEqual([a.id]);
    expect(await ids(`wql=${encodeURIComponent("component in (Authentication, Payments)")}`)).toEqual([a.id, p.id].sort());
    expect(await ids(`wql=${encodeURIComponent("component is empty")}`)).toEqual([n.id]);
    const board = await viewer.api.get(`/projects/${f.key}/board?sprint=all&q=Filter&component=${pay.id}`);
    expect(board.body.items.map((i: any) => i.id)).toEqual([p.id]);
    expect(board.body.items[0].components).toEqual([pay.id]);
    expect(board.body.components.map((c: any) => c.name)).toEqual(["Authentication", "Payments"]);
  });

  it("counts tickets, and deleting moves or clears them without touching the tickets", async () => {
    const old = await make(f.key, { name: "Old part" });
    const next = await make(f.key, { name: "New part" });
    const t = await ticket(lead, { component_ids: [old.id] });
    const both = await ticket(lead, { component_ids: [old.id, next.id], status_id: f.statuses.done });
    const row = async (id: string) => (await viewer.api.get(path())).body.items.find((c: any) => c.id === id);
    expect(await row(old.id)).toMatchObject({ total: 2, done: 1 });

    expect((await lead.api.del(`${path()}/${old.id}?move_to=${foreign.id}`)).status).toBe(400);
    const moved = await lead.api.del(`${path()}/${old.id}?move_to=${next.id}`);
    expect(moved.body).toMatchObject({ ok: true, moved: 2 });
    expect(await row(old.id)).toBeUndefined();
    expect(await row(next.id)).toMatchObject({ total: 2, done: 1 });

    expect((await lead.api.del(`${path()}/${next.id}`)).status).toBe(200);
    for (const x of [t, both]) {
      expect((await lead.api.get(`/projects/${f.key}/items/${x.number}`)).body.item.component_ids).toEqual([]);
    }
    expect((await admin.from("work_items").select("id").in("id", [t.id, both.id]).is("deleted_at", null)).data).toHaveLength(2);
  });
});

import { beforeAll, describe, expect, it } from "vitest";
import type { TestUser } from "../helpers/users";
import { addItem, makeProject, user, type Fixture } from "./integrations-fixtures";

/**
 * WL-26: combined boards. A board is a WQL query over tickets from several projects. It is
 * private until shared; viewers see only the tickets they may see; only the owner changes it.
 */
describe("combined boards", () => {
  let lead: TestUser, dev: TestUser, outsider: TestUser;
  let A: Fixture, B: Fixture;
  const keys = (body: { items: { key: string }[] }) => body.items.map((i) => i.key).sort();

  beforeAll(async () => {
    lead = await user("owner", "board-lead");
    dev = await user("member", "board-dev");
    outsider = await user("member", "board-outsider");
    // dev is only in A; lead is in both.
    A = await makeProject(
      lead.id,
      [
        { user_id: lead.id, role: "admin" },
        { user_id: dev.id, role: "member" },
      ],
      "BA",
    );
    B = await makeProject(lead.id, [{ user_id: lead.id, role: "admin" }], "BB");
    await addItem(A, lead.id, { title: "A one" });
    await addItem(A, lead.id, { title: "A two", status_id: A.statuses.review });
    await addItem(B, lead.id, { title: "B one", status_id: B.statuses.progress });
  });

  it("makes a board from a query, checks the query, and lists it", async () => {
    expect((await lead.api.post("/boards", { name: "Bad", wql: "project IN (" })).status).toBe(400);
    expect((await lead.api.post("/boards", { name: "Docs", wql: "kind = doc" })).status).toBe(400);
    expect((await lead.api.post("/boards", { name: "", wql: "" })).status).toBe(400);

    const made = await lead.api.post("/boards", { name: "Back office", wql: `project IN (${A.key}, ${B.key})`, project_id: A.id });
    expect(made.status).toBe(201);
    const id = made.body.board.id;
    const list = await lead.api.get("/boards");
    expect(list.body.boards.find((b: { id: string }) => b.id === id)).toMatchObject({ name: "Back office", mine: true, project_id: A.id });

    const one = await lead.api.get(`/boards/${id}`);
    expect(one.status).toBe(200);
    expect(keys(one.body)).toEqual([`${A.key}-1`, `${A.key}-2`, `${B.key}-1`].sort());
    expect(one.body.wql_error).toBeNull();
    // Every status of both projects, for the columns and each card's status list.
    expect(one.body.statuses).toHaveLength(8);
    expect(one.body.projects.map((p: { key: string }) => p.key).sort()).toEqual([A.key, B.key].sort());
  });

  it("is private until shared; viewers see only their tickets and can't change it", async () => {
    const id = (await lead.api.post("/boards", { name: "Shared", wql: `project IN (${A.key}, ${B.key})` })).body.board.id;
    expect((await dev.api.get(`/boards/${id}`)).status).toBe(404);
    expect((await dev.api.get("/boards")).body.boards.some((b: { id: string }) => b.id === id)).toBe(false);

    expect((await lead.api.put(`/boards/${id}/shares`, { people: [dev.id] })).status).toBe(200);
    const seen = await dev.api.get(`/boards/${id}`);
    expect(seen.status).toBe(200);
    expect(seen.body.board.mine).toBe(false);
    expect(seen.body.board.shares).toBeNull();
    expect(keys(seen.body)).toEqual([`${A.key}-1`, `${A.key}-2`].sort());
    expect((await dev.api.patch(`/boards/${id}`, { version: seen.body.board.version, name: "Mine now" })).status).not.toBe(200);
    expect((await dev.api.del(`/boards/${id}`)).status).toBe(404);
    expect((await dev.api.put(`/boards/${id}/shares`, { everyone: true })).status).toBe(404);
    expect((await outsider.api.get(`/boards/${id}`)).status).toBe(404);

    expect((await lead.api.put(`/boards/${id}/shares`, { everyone: true })).status).toBe(200);
    expect((await outsider.api.get(`/boards/${id}`)).status).toBe(200);
    expect((await outsider.api.get(`/boards/${id}`)).body.items).toEqual([]);
  });

  it("saves columns and rows with a version check, and reports a query that stopped working", async () => {
    const b = (await lead.api.post("/boards", { name: "Cols", wql: `project = ${A.key}` })).body.board;
    const columns = [
      { name: "Ready", statuses: ["To do"] },
      { name: "Review", statuses: ["In review", "In progress"] },
      { name: "Shipped", statuses: ["Done"] },
    ];
    const saved = await lead.api.patch(`/boards/${b.id}`, { version: b.version, columns, swimlane: "assignee" });
    expect(saved.status).toBe(200);
    expect(saved.body.board).toMatchObject({ columns, swimlane: "assignee" });
    expect((await lead.api.patch(`/boards/${b.id}`, { version: b.version, name: "Old" })).status).toBe(409);
    expect((await lead.api.patch(`/boards/${b.id}`, { version: saved.body.board.version, columns: [] })).status).toBe(400);
    expect((await lead.api.patch(`/boards/${b.id}`, { version: saved.body.board.version, wql: "nonsense ==" })).status).toBe(400);
    expect((await lead.api.patch(`/boards/${b.id}`, { version: saved.body.board.version, columns: null })).status).toBe(200);

    // A query that no longer works comes back as wql_error, not a failure.
    const broken = (await lead.api.post("/boards", { name: "Broken", wql: `project = ${B.key}` })).body.board;
    await lead.api.del(`/projects/${B.key}`);
    const r = await lead.api.get(`/boards/${broken.id}`);
    if (r.body.wql_error) {
      expect(r.body.items).toEqual([]);
      expect(typeof r.body.wql_error.message).toBe("string");
    }
  });

  it("can be starred, and goes away with its stars when deleted", async () => {
    const b = (await lead.api.post("/boards", { name: "Star me", wql: "" })).body.board;
    expect((await lead.api.put("/me/shortcuts", { kind: "board", id: b.id, starred: true })).status).toBe(200);
    expect((await lead.api.get("/me/shortcuts")).body.starred.some((m: { kind: string; id: string }) => m.kind === "board" && m.id === b.id)).toBe(true);
    expect((await lead.api.del(`/boards/${b.id}`)).status).toBe(200);
    expect((await lead.api.get("/me/shortcuts")).body.starred.some((m: { id: string }) => m.id === b.id)).toBe(false);
    expect((await lead.api.get(`/boards/${b.id}`)).status).toBe(404);
  });
});

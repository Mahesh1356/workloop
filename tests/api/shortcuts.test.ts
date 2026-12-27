import { beforeAll, describe, expect, it } from "vitest";
import type { TestUser } from "../helpers/users";
import { makeProject, user, type Fixture } from "./integrations-fixtures";

let a: TestUser;
let b: TestUser;
let f: Fixture;

beforeAll(async () => {
  a = await user("member", "short-a");
  b = await user("member", "short-b");
  f = await makeProject(a.id, [{ user_id: a.id, role: "admin" }], "SH");
});

describe("starred and recent", () => {
  it("stars and unstars, only for me", async () => {
    expect((await a.api.put("/me/shortcuts", { kind: "project", id: f.id, starred: true })).status).toBe(200);
    expect((await a.api.put("/me/shortcuts", { kind: "project", id: f.id, starred: true })).status).toBe(200);
    const mine = (await a.api.get("/me/shortcuts")).body;
    expect(mine.starred).toEqual([expect.objectContaining({ kind: "project", id: f.id })]);
    expect((await b.api.get("/me/shortcuts")).body.starred).toEqual([]);
    await a.api.put("/me/shortcuts", { kind: "project", id: f.id, starred: false });
    expect((await a.api.get("/me/shortcuts")).body.starred).toEqual([]);
  });

  it("remembers what I opened, latest first, and keeps 20 per kind", async () => {
    for (let i = 0; i < 22; i++) await a.api.post("/me/recent", { kind: "form", id: crypto.randomUUID() });
    await a.api.post("/me/recent", { kind: "project", id: f.id });
    const r = (await a.api.get("/me/shortcuts")).body.recent as { kind: string; id: string }[];
    expect(r[0]).toEqual(expect.objectContaining({ kind: "project", id: f.id }));
    expect(r.filter((x) => x.kind === "form")).toHaveLength(20);
  });

  it("rejects unknown kinds", async () => {
    expect((await a.api.put("/me/shortcuts", { kind: "ticket", id: f.id, starred: true })).status).toBe(400);
  });
});

import { beforeAll, describe, expect, it } from "vitest";
import { uniqueKey, type TestUser } from "../helpers/users";
import { addItem, makeProject, user, type Fixture } from "./integrations-fixtures";

let owner: TestUser;
let member: TestUser;
let src: Fixture;
let dst: Fixture;

beforeAll(async () => {
  owner = await user("member", "copy-owner");
  member = await user("member", "copy-member");
  src = await makeProject(owner.id, [{ user_id: owner.id, role: "admin" }, { user_id: member.id, role: "member" }], "CS");
  dst = await makeProject(owner.id, [{ user_id: owner.id, role: "admin" }, { user_id: member.id, role: "member" }], "CD");
});

const names = async (key: string, kind: string) =>
  ((await owner.api.get(`/projects/${key}/${kind}`)).body.items as { name: string }[]).map((x) => x.name);

describe("copy settings from another project", () => {
  it("adds only what's missing, at the end, and a second copy adds nothing", async () => {
    expect((await owner.api.post(`/projects/${src.key}/statuses`, { name: "QA check", category: "in_progress" })).status).toBe(201);
    expect((await owner.api.post(`/projects/${src.key}/fields`, { name: "Customer", kind: "text" })).status).toBe(201);
    expect((await owner.api.post(`/projects/${src.key}/priorities`, { name: "P0 Blocker", level: "urgent" })).status).toBe(201);
    const before = await names(dst.key, "statuses");

    const s = await owner.api.post(`/projects/${dst.key}/statuses/copy`, { from: src.key });
    expect(s.status).toBe(200);
    expect(s.body.copied).toBe(1);
    expect(await names(dst.key, "statuses")).toEqual([...before, "QA check"]);
    expect((await owner.api.post(`/projects/${dst.key}/statuses/copy`, { from: src.key })).body.copied).toBe(0);

    expect((await owner.api.post(`/projects/${dst.key}/fields/copy`, { from: src.key })).body.copied).toBe(1);
    expect(await names(dst.key, "fields")).toContain("Customer");
    expect((await owner.api.post(`/projects/${dst.key}/priorities/copy`, { from: src.key })).body.copied).toBe(1);
    expect((await owner.api.post(`/projects/${dst.key}/types/copy`, { from: src.key })).body.copied).toBe(0);
  });

  it("people without project settings rights can't copy, and a project can't copy from itself", async () => {
    expect((await member.api.post(`/projects/${dst.key}/statuses/copy`, { from: src.key })).status).toBe(403);
    expect((await owner.api.post(`/projects/${dst.key}/types/copy`, { from: dst.key })).status).toBe(400);
  });
});

describe("duplicate a project", () => {
  it("copies settings, workflow, types, priorities, labels and fields but no tickets", async () => {
    await owner.api.post(`/projects/${src.key}/labels`, { name: "customer", color: "#3b82f6" });
    await addItem(src, owner.id, { title: "Stays behind" });
    const want = uniqueKey("CX");
    const r = await owner.api.post(`/projects/${src.key}/duplicate`, { name: "Copy of source", key: want, members: false });
    expect(r.status).toBe(201);
    const key = r.body.project.key as string;
    expect(key).toBe(want);
    for (const kind of ["statuses", "types", "priorities", "labels", "fields"]) {
      expect(await names(key, kind)).toEqual(await names(src.key, kind));
    }
    const items = (await owner.api.get(`/projects/${key}/items`)).body.items as unknown[];
    expect(items).toHaveLength(0);
    const people = (await owner.api.get(`/projects/${key}/members`)).body.members as { user_id: string | null }[];
    expect(people.map((m) => m.user_id)).toEqual([owner.id]);
  });

  it("can bring the same members, and refuses a key that's taken", async () => {
    const key = uniqueKey("CY");
    const r = await owner.api.post(`/projects/${src.key}/duplicate`, { name: "With people", key, members: true });
    expect(r.status).toBe(201);
    const people = (await owner.api.get(`/projects/${key}/members`)).body.members as { user_id: string | null; role: string }[];
    expect(people.find((m) => m.user_id === member.id)?.role).toBe("member");
    expect((await owner.api.post(`/projects/${src.key}/duplicate`, { name: "Again", key })).status).toBe(409);
  });
});

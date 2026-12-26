import { beforeAll, describe, expect, it } from "vitest";
import { admin, type TestUser } from "../helpers/users";
import { addItem, makeProject, user, type Fixture } from "./integrations-fixtures";

let me: TestUser;
let other: TestUser;
let f: Fixture;
const ids: Record<string, string> = {};

beforeAll(async () => {
  me = await user("member", "mywork-me");
  other = await user("member", "mywork-other");
  f = await makeProject(other.id, [{ user_id: me.id, role: "member" }, { user_id: other.id, role: "admin" }], "MW");
  ids.open = (await addItem(f, other.id, { assignee_id: me.id, title: "Open and mine" })).id;
  ids.recent = (await addItem(f, other.id, { assignee_id: me.id, status_id: f.statuses.done, title: "Finished this week" })).id;
  ids.old = (await addItem(f, other.id, { assignee_id: me.id, status_id: f.statuses.done, title: "Finished long ago" })).id;
  ids.reported = (await addItem(f, me.id, { assignee_id: other.id, title: "I reported it" })).id;
  ids.watched = (await addItem(f, other.id, { assignee_id: other.id, title: "I watch it" })).id;
  const now = Date.now();
  await admin.from("work_items").update({ completed_at: new Date(now - 2 * 86_400_000).toISOString() } as never).eq("id", ids.recent);
  await admin.from("work_items").update({ completed_at: new Date(now - 40 * 86_400_000).toISOString() } as never).eq("id", ids.old);
});

const titles = (body: { items: { title: string }[] }) => body.items.map((i) => i.title).sort();

describe("my work lists", () => {
  it("shows open tickets assigned to me by default", async () => {
    const r = await me.api.get("/my-work");
    expect(r.status).toBe(200);
    expect(titles(r.body)).toEqual(["Open and mine"]);
    expect(Array.isArray(r.body.sprints)).toBe(true);
  });

  it("adds tickets finished in the last 7 or 30 days on request", async () => {
    expect(titles((await me.api.get("/my-work?done_days=7")).body)).toEqual(["Finished this week", "Open and mine"]);
    expect(titles((await me.api.get("/my-work?done_days=30")).body)).toEqual(["Finished this week", "Open and mine"]);
    expect((await me.api.get("/my-work?done_days=5")).status).toBe(400);
  });

  it("lists tickets I reported and tickets I watch", async () => {
    expect(titles((await me.api.get("/my-work?scope=reported")).body)).toEqual(["I reported it"]);
    // Reporters and assignees watch their tickets automatically.
    expect(titles((await me.api.get("/my-work?scope=watching")).body)).toEqual(["I reported it", "Open and mine"]);
    expect((await me.api.post(`/items/${ids.watched}/watch`, {})).status).toBeLessThan(300);
    expect(titles((await me.api.get("/my-work?scope=watching")).body)).toContain("I watch it");
    expect((await me.api.get("/my-work?scope=everything")).status).toBe(400);
  });

  it("saves the My work layout with each list's options", async () => {
    const layout = [
      { id: "c", kind: "mw_counts", size: "xl" },
      { id: "t", kind: "mw_tickets", size: "l", options: { scope: "watching", group: "priority", priorities: ["high"] } },
    ];
    const p = await me.api.patch("/me/layout", { my_work: layout });
    expect(p.status).toBe(200);
    expect((await me.api.get("/me/layout")).body.my_work).toEqual(layout);
    expect((await me.api.patch("/me/layout", { my_work: [{ id: "h", kind: "health", size: "xl" }] })).status).toBe(400);
    expect((await me.api.patch("/me/layout", { my_work: [{ id: "t", kind: "mw_tickets", size: "l", options: { group: "nope" } }] })).status).toBe(400);
    expect((await me.api.patch("/me/layout", { my_work: null })).body.my_work).toBeNull();
  });
});

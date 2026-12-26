/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, describe, expect, it } from "vitest";
import { admin, type TestUser } from "../helpers/users";
import { addItem, makeProject, user, type Fixture } from "./integrations-fixtures";

/** WL-8: watchers hear what changed, and quick edits by one person share one notice. */
describe("watched ticket changes", () => {
  let owner: TestUser, dev: TestUser;
  let P: Fixture;
  let item: { id: string; number: number };

  const edit = async (fields: Record<string, unknown>) => {
    // GET /items/:id is a short lookup without the version, so read it from the table.
    const cur = await admin.from("work_items").select("version").eq("id", item.id).single();
    expect(cur.error).toBeNull();
    const r = await owner.api.patch(`/items/${item.id}`, { version: cur.data!.version, ...fields });
    expect(r.status).toBe(200);
  };
  const mine = async () => {
    const n = await dev.api.get("/notifications?limit=100");
    expect(n.status).toBe(200);
    return n.body.notifications.filter((x: any) => x.entity_id === item.id && x.kind === "watched_changed");
  };

  beforeAll(async () => {
    owner = await user("owner", "watch-owner");
    dev = await user("member", "watch-dev");
    P = await makeProject(owner.id, [{ user_id: owner.id, role: "admin" }, { user_id: dev.id, role: "member" }], "W");
    // The reporter watches automatically.
    item = await addItem(P, dev.id);
  });

  it("title and description edits by one person become one notice that says both", async () => {
    await edit({ title: "Login page, renamed" });
    let n = await mine();
    expect(n).toHaveLength(1);
    expect(n[0].changes).toEqual(["title"]);

    await edit({ description: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "New steps" }] }] } });
    n = await mine();
    expect(n).toHaveLength(1);
    expect(n[0].changes).toEqual(["title", "description"]);
    expect(n[0].title).toContain("Login page, renamed");
  });

  it("once read, the next change is a new notice", async () => {
    const before = await mine();
    const read = await dev.api.post("/notifications/read", { ids: before.map((x: any) => x.id) });
    expect(read.status).toBe(200);
    await edit({ status_id: P.statuses.progress });
    const n = await mine();
    expect(n).toHaveLength(2);
    expect(n[0].changes).toEqual(["status"]);
    expect(n[0].read_at).toBeNull();
  });

  it("an edit after the notice was emailed gets its own notice, so it's emailed too", async () => {
    const [latest] = await mine();
    // The unread status notice has gone out by email.
    await admin.from("notifications").update({ emailed_at: new Date().toISOString() }).eq("id", latest.id);
    await edit({ title: "Login page, renamed again" });
    const n = await mine();
    expect(n).toHaveLength(3);
    expect(n[0].changes).toEqual(["title"]);
    expect(n[1].id).toBe(latest.id);
    expect(n[1].changes).toEqual(["status"]);
  });

  it("never tells people about their own edits", async () => {
    const n = await owner.api.get("/notifications?limit=100");
    expect(n.body.notifications.filter((x: any) => x.entity_id === item.id && x.kind === "watched_changed")).toEqual([]);
  });
});

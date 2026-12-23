/* eslint-disable @typescript-eslint/no-explicit-any */
import { createHmac, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { admin, type TestUser } from "../helpers/users";
import { BASE_URL } from "../helpers/env";
import { addItem, makeProject, user, type Fixture } from "./integrations-fixtures";

let owner: TestUser;
let A: Fixture;
let conn: { id: string; secret: string; url: string };

async function deliver(path: string, eventKey: string, payload: unknown, secret: string | null) {
  const body = JSON.stringify(payload);
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-event-key": eventKey,
      "x-request-uuid": randomUUID(),
      ...(secret ? { "x-hub-signature": "sha256=" + createHmac("sha256", secret).update(body).digest("hex") } : {}),
    },
    body,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const repository = { full_name: "acme/api", links: { html: { href: "https://bitbucket.org/acme/api" } }, mainbranch: { name: "main" } };

describe("Bitbucket Cloud webhooks", () => {
  beforeAll(async () => {
    await admin.from("rate_limit_hits").delete().like("key", "signin:%");
    owner = await user("owner");
    A = await makeProject(owner.id, [], "B");
    const r = await owner.api.post(`/integrations/github/projects/${A.key}/connections`, { name: "acme/api", provider: "bitbucket" });
    expect(r.status).toBe(201);
    expect(r.body.payload_url).toContain("/api/v1/integrations/bitbucket/webhook/");
    conn = { id: r.body.connection.id, secret: r.body.secret, url: new URL(r.body.payload_url).pathname };
  });

  it("refuses a wrong signature and the GitHub address", async () => {
    expect((await deliver(conn.url, "repo:push", { repository }, "wrong-secret-wrong-secret-wrong-secret")).status).toBe(401);
    expect((await deliver(conn.url, "repo:push", { repository }, null)).status).toBe(401);
    expect((await deliver(`/api/v1/integrations/github/webhook/${conn.id}`, "repo:push", { repository }, conn.secret)).status).toBe(404);
  });

  it("links a pull request, moves the ticket on merge and names Bitbucket in history", async () => {
    const item = await addItem(A, owner.id);
    const key = `${A.key}-${item.number}`;
    const pr = (event: string, state: string) => ({ repository, pullrequest: { id: 7, title: `${key} Add search`, state, links: { html: { href: "https://bitbucket.org/acme/api/pull-requests/7" } }, author: { display_name: "Asha" }, source: { branch: { name: "feature/search" } } } });
    const opened = await deliver(conn.url, "pullrequest:created", pr("pullrequest:created", "OPEN"), conn.secret);
    expect(opened.status).toBe(200);
    expect(opened.body.linked).toBe(1);
    const merged = await deliver(conn.url, "pullrequest:fulfilled", pr("pullrequest:fulfilled", "MERGED"), conn.secret);
    expect(merged.body.moved).toBe(1);
    const row = await admin.from("work_items").select("status_id").eq("id", item.id).single();
    expect(row.data!.status_id).toBe(A.statuses.done);

    const refs = await owner.api.get(`/integrations/github/items/${item.id}`);
    expect(refs.body.refs[0]).toMatchObject({ kind: "pr", number: 7, state: "merged", provider: "bitbucket" });
    const log = await admin.from("activity_log").select("actor_label,summary,action,entity_type").eq("work_item_id", item.id);
    expect(log.data!.some((l) => l.action === "github" && l.actor_label === "bitbucket" && l.summary === "Bitbucket")).toBe(true);
    expect(log.data!.filter((l) => l.entity_type === "work_items" && l.action === "update").every((l) => l.actor_label === "bitbucket")).toBe(true);

    const list = await owner.api.get(`/integrations/github/projects/${A.key}/connections`);
    const c = list.body.connections.find((x: any) => x.id === conn.id);
    expect(c.provider).toBe("bitbucket");
    expect(c.repo_full_name).toBe("acme/api");
    expect(c.deliveries[0].event).toBe("pullrequest");
  });

  it("links commits from a push", async () => {
    const item = await addItem(A, owner.id);
    const key = `${A.key}-${item.number}`;
    const sha = "c".repeat(40);
    const r = await deliver(conn.url, "repo:push", { repository, push: { changes: [{ new: { type: "branch", name: "main" }, commits: [{ hash: sha, message: `${key} tidy`, author: { raw: "Asha <a@x.io>" } }] }] } }, conn.secret);
    expect(r.body.linked).toBe(1);
    const refs = await owner.api.get(`/integrations/github/items/${item.id}`);
    expect(refs.body.refs[0]).toMatchObject({ kind: "commit", sha, author: "Asha" });
  });
});

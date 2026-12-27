import { createHmac, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, afterAll } from "vitest";
import { admin, makeApi, type TestUser } from "../helpers/users";
import { BASE_URL } from "../helpers/env";
import { addItem, makeProject, user, type Fixture } from "./integrations-fixtures";

let owner: TestUser, member: TestUser, viewer: TestUser, outsider: TestUser;
let A: Fixture, B: Fixture;
let conn: { id: string; secret: string; version: number };
const cpu: Record<string, string> = {};

function sign(secret: string, body: string) {
  return "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
}

async function deliver(id: string, event: string, payload: unknown, secret: string | null = conn.secret, extra: Record<string, string> = {}) {
  const body = JSON.stringify(payload);
  const res = await fetch(`${BASE_URL}/api/v1/integrations/github/webhook/${id}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-github-event": event,
      "x-github-delivery": randomUUID(),
      ...(secret ? { "x-hub-signature-256": sign(secret, body) } : {}),
      ...extra,
    },
    body,
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, body: json, headers: res.headers };
}

const repo = { full_name: "acme/web", html_url: "https://github.com/acme/web", default_branch: "main" };
const sha = () => randomUUID().replace(/-/g, "").padEnd(40, "0").slice(0, 40);

function pushPayload(branch: string, messages: string[]) {
  return {
    ref: `refs/heads/${branch}`,
    repository: repo,
    sender: { login: "octo" },
    commits: messages.map((m) => {
      const id = sha();
      return { id, message: m, url: `https://github.com/acme/web/commit/${id}`, author: { name: "Octo Cat", username: "octo" } };
    }),
  };
}

function prPayload(number: number, title: string, action: string, merged: boolean, head = "feature/x") {
  return {
    action,
    number,
    repository: repo,
    pull_request: {
      number, title, body: "Some details", html_url: `https://github.com/acme/web/pull/${number}`,
      state: action === "closed" ? "closed" : "open", merged, user: { login: "octo" }, head: { ref: head },
    },
  };
}

/** Deliveries can change the connection (repo name), so read the current version first. */
async function freshVersion() {
  const list = await owner.api.get(`/integrations/github/projects/${A.key}/connections`);
  return list.body.connections.find((c: { id: string }) => c.id === conn.id).version as number;
}

async function refsOf(itemId: string, api = member.api) {
  const r = await api.get(`/integrations/github/items/${itemId}`);
  return r;
}

beforeAll(async () => {
  owner = await user("owner");
  member = await user("member");
  viewer = await user("guest", "viewer");
  outsider = await user("guest", "outsider");
  A = await makeProject(owner.id, [
    { user_id: member.id, role: "member" },
    { user_id: viewer.id, role: "viewer" },
  ]);
  B = await makeProject(owner.id, [{ user_id: member.id, role: "member" }]);
});

afterAll(() => {
  console.log("[integrations] Server-Timing:", JSON.stringify(cpu, null, 1));
});

describe("connections", () => {
  it("only project admins can create or list connections", async () => {
    expect((await member.api.post(`/integrations/github/projects/${A.key}/connections`, {})).status).toBe(403);
    expect((await member.api.get(`/integrations/github/projects/${A.key}/connections`)).status).toBe(403);
    expect((await viewer.api.post(`/integrations/github/projects/${A.key}/connections`, {})).status).toBe(403);
    expect((await outsider.api.get(`/integrations/github/projects/${A.key}/connections`)).status).toBe(404);
    expect((await makeApi().get(`/integrations/github/projects/${A.key}/connections`)).status).toBe(401);
  });

  it("creates a connection and shows the secret once", async () => {
    const r = await owner.api.post(`/integrations/github/projects/${A.key}/connections`, { name: "acme/web" });
    expect(r.status).toBe(201);
    expect(r.body.secret).toMatch(/^[0-9a-f]{64}$/);
    expect(r.body.payload_url).toContain(`/api/v1/integrations/github/webhook/${r.body.connection.id}`);
    expect(r.body.connection.move_to_done_on_merge).toBe(true);
    conn = { id: r.body.connection.id, secret: r.body.secret, version: r.body.connection.version };

    const list = await owner.api.get(`/integrations/github/projects/${A.key}/connections`);
    expect(list.status).toBe(200);
    expect(list.body.connections).toHaveLength(1);
    expect(JSON.stringify(list.body)).not.toContain(conn.secret);
    expect(list.body.connections[0]).not.toHaveProperty("secret");

    // and the table can't be read through the API's own client either
    const direct = await member.api.get(`/integrations/github/projects/${A.key}/connections`);
    expect(direct.status).toBe(403);
  });

  it("member can't change or delete a connection (hidden by RLS)", async () => {
    expect((await member.api.patch(`/integrations/github/connections/${conn.id}`, { version: conn.version, move_to_done_on_merge: false })).status).toBe(404);
    expect((await member.api.del(`/integrations/github/connections/${conn.id}`)).status).toBe(404);
    expect((await member.api.post(`/integrations/github/connections/${conn.id}/secret`)).status).toBe(403);
  });
});

describe("webhook", () => {
  it("rejects a bad or missing signature with 401 and unknown connections with 404", async () => {
    const payload = pushPayload("main", ["nothing"]);
    expect((await deliver(conn.id, "push", payload, "wrong-secret-wrong-secret-wrong-secret")).status).toBe(401);
    expect((await deliver(conn.id, "push", payload, null)).status).toBe(401);
    expect((await deliver(randomUUID(), "push", payload)).status).toBe(404);
  });

  it("answers GitHub's ping", async () => {
    const r = await deliver(conn.id, "ping", { zen: "Keep it logically awesome.", repository: repo });
    expect(r.status).toBe(200);
    expect(r.body.status).toBe("ok");
  });

  it("links a commit that mentions the ticket key (any case), and the branch", async () => {
    const item = await addItem(A, member.id, { title: "Login form" });
    const key = `${A.key}-${item.number}`;
    const payload = pushPayload(`${key.toLowerCase()}-login-form`, [`Start ${key}: add login form`, "Unrelated tidy-up"]);
    const r = await deliver(conn.id, "push", payload);
    cpu["POST webhook push"] = r.headers.get("server-timing") ?? "";
    expect(r.status).toBe(200);
    // 2 commits (the second via the branch name) + the branch itself
    expect(r.body.linked).toBe(3);
    const refs = await refsOf(item.id);
    expect(refs.status).toBe(200);
    const commits = refs.body.refs.filter((x: { kind: string }) => x.kind === "commit");
    expect(commits).toHaveLength(2);
    expect(commits.map((c: { sha: string }) => c.sha)).toContain(payload.commits[0]!.id);
    expect(commits[0].url).toMatch(/^https:\/\/github.com\/acme\/web\/commit\//);
    expect(refs.body.refs.find((x: { kind: string }) => x.kind === "branch").title).toBe(`${key.toLowerCase()}-login-form`);

    // redelivery is idempotent
    await deliver(conn.id, "push", payload);
    expect((await refsOf(item.id)).body.refs).toHaveLength(3);

    // viewers see refs; people without access get 404
    expect((await refsOf(item.id, viewer.api)).status).toBe(200);
    expect((await refsOf(item.id, outsider.api)).status).toBe(404);
  });

  it("ignores keys from other projects", async () => {
    const other = await addItem(B, member.id, { title: "Other project ticket" });
    const r = await deliver(conn.id, "push", pushPayload("main", [`Fix ${B.key}-${other.number} in passing`]));
    expect(r.status).toBe(200);
    expect(r.body.linked).toBe(0);
    expect(r.body.ignored).toBeGreaterThan(0);
    expect((await refsOf(other.id)).body.refs).toEqual([]);
  });

  it("moves the ticket to Done when the PR merges (setting on), logged as GitHub", async () => {
    const item = await addItem(A, member.id, { title: "Checkout bug" });
    const key = `${A.key}-${item.number}`;
    const opened = await deliver(conn.id, "pull_request", prPayload(41, `${key} fix checkout`, "opened", false));
    expect(opened.body.linked).toBe(1);
    expect(opened.body.moved).toBe(0);
    let row = await admin.from("work_items").select("status_id,completed_at").eq("id", item.id).single();
    expect(row.data!.status_id).toBe(A.statuses.todo);

    const merged = await deliver(conn.id, "pull_request", prPayload(41, `${key} fix checkout`, "closed", true));
    cpu["POST webhook pr merged"] = merged.headers.get("server-timing") ?? "";
    expect(merged.status).toBe(200);
    expect(merged.body.moved).toBe(1);
    row = await admin.from("work_items").select("status_id,completed_at").eq("id", item.id).single();
    expect(row.data!.status_id).toBe(A.statuses.done);
    expect(row.data!.completed_at).not.toBeNull();

    const refs = await refsOf(item.id);
    expect(refs.body.refs).toHaveLength(1);
    expect(refs.body.refs[0]).toMatchObject({ kind: "pr", number: 41, state: "merged", author: "octo" });

    const log = await admin.from("activity_log").select("actor_id,actor_label,summary,action,entity_type").eq("work_item_id", item.id);
    expect(log.data!.some((l) => l.summary === "GitHub" && l.actor_id === null && l.action === "github" && l.actor_label === "github")).toBe(true);
    // the status change itself has no person as actor and is labelled GitHub
    const moves = log.data!.filter((l) => l.entity_type === "work_items" && l.action === "update" && (l.summary ?? "").includes("status_id"));
    expect(moves.length).toBeGreaterThan(0);
    expect(moves.every((l) => l.actor_id === null && l.actor_label === "github")).toBe(true);
  });

  it("a merged PR also closes tickets named only in its branch's commits, once per merge", async () => {
    const named = await addItem(A, member.id, { title: "Newest activity first" });
    const key = `${A.key}-${named.number}`;
    const branch = `tidy-${Date.now()}`;
    // The PR's title, branch and description have no key; only a commit does.
    await deliver(conn.id, "push", pushPayload(branch, [`${key}: newest activity first`]));
    expect((await admin.from("work_items").select("status_id").eq("id", named.id).single()).data!.status_id).toBe(A.statuses.todo);
    const merged = await deliver(conn.id, "pull_request", prPayload(77, "Tidy up", "closed", true, branch));
    expect(merged.status).toBe(200);
    expect(merged.body).toMatchObject({ moved: 1, status: "ok" });
    expect((await admin.from("work_items").select("status_id").eq("id", named.id).single()).data!.status_id).toBe(A.statuses.done);

    // Reopened later, then the branch merges again with no new commit naming it: stays open.
    await admin.from("work_items").update({ status_id: A.statuses.todo, completed_at: null }).eq("id", named.id);
    const again = await deliver(conn.id, "pull_request", prPayload(78, "Tidy up more", "closed", true, branch));
    expect(again.body.moved).toBe(0);
    expect((await admin.from("work_items").select("status_id").eq("id", named.id).single()).data!.status_id).toBe(A.statuses.todo);
  });

  it("does not move the ticket when the setting is off", async () => {
    const off = await owner.api.patch(`/integrations/github/connections/${conn.id}`, { version: await freshVersion(), move_to_done_on_merge: false });
    expect(off.status).toBe(200);
    expect(off.body.connection.move_to_done_on_merge).toBe(false);
    conn.version = off.body.connection.version;
    const item = await addItem(A, member.id, { title: "Profile page" });
    const r = await deliver(conn.id, "pull_request", prPayload(42, `Profile page (${A.key}-${item.number})`, "closed", true));
    expect(r.body.linked).toBe(1);
    expect(r.body.moved).toBe(0);
    const row = await admin.from("work_items").select("status_id").eq("id", item.id).single();
    expect(row.data!.status_id).toBe(A.statuses.todo);
    expect((await refsOf(item.id)).body.refs[0].state).toBe("merged");
  });

  it("moves on 'fixes KEY' in a default-branch commit only when that option is on", async () => {
    const item = await addItem(A, member.id);
    const key = `${A.key}-${item.number}`;
    await deliver(conn.id, "push", pushPayload("main", [`Tidy. fixes ${key}`]));
    expect((await admin.from("work_items").select("status_id").eq("id", item.id).single()).data!.status_id).toBe(A.statuses.todo);
    const on = await owner.api.patch(`/integrations/github/connections/${conn.id}`, { version: await freshVersion(), done_on_fixes_commit: true });
    conn.version = on.body.connection.version;
    // a feature branch does not count
    await deliver(conn.id, "push", pushPayload("feature/y", [`More. fixes ${key}`]));
    expect((await admin.from("work_items").select("status_id").eq("id", item.id).single()).data!.status_id).toBe(A.statuses.todo);
    const r = await deliver(conn.id, "push", pushPayload("main", [`Done. Fixes ${key}`]));
    expect(r.body.moved).toBe(1);
    expect((await admin.from("work_items").select("status_id").eq("id", item.id).single()).data!.status_id).toBe(A.statuses.done);
  });

  it("lists recent deliveries for admins", async () => {
    const list = await owner.api.get(`/integrations/github/projects/${A.key}/connections`);
    const c = list.body.connections[0];
    expect(c.repo_full_name).toBe("acme/web");
    expect(c.deliveries.length).toBeGreaterThan(3);
    expect(c.deliveries[0]).toHaveProperty("status");
    expect(c.refs_count).toBeGreaterThan(0);
  });

  it("rotating the secret invalidates the old one; deleting the connection stops deliveries", async () => {
    const old = conn.secret;
    const rot = await owner.api.post(`/integrations/github/connections/${conn.id}/secret`);
    expect(rot.status).toBe(200);
    expect(rot.body.secret).toMatch(/^[0-9a-f]{64}$/);
    expect((await deliver(conn.id, "ping", { repository: repo }, old)).status).toBe(401);
    expect((await deliver(conn.id, "ping", { repository: repo }, rot.body.secret)).status).toBe(200);
    expect((await owner.api.del(`/integrations/github/connections/${conn.id}`)).status).toBe(200);
    expect((await deliver(conn.id, "ping", { repository: repo }, rot.body.secret)).status).toBe(404);
  });

  it("editors can unlink a wrong ref; viewers can't", async () => {
    const r2 = await owner.api.post(`/integrations/github/projects/${A.key}/connections`, {});
    const item = await addItem(A, member.id);
    await deliver(r2.body.connection.id, "pull_request", prPayload(77, `${A.key}-${item.number}`, "opened", false), r2.body.secret);
    const ref = (await refsOf(item.id)).body.refs[0];
    expect((await viewer.api.del(`/integrations/github/refs/${ref.id}`)).status).toBe(404);
    expect((await member.api.del(`/integrations/github/refs/${ref.id}`)).status).toBe(200);
    expect((await refsOf(item.id)).body.refs).toEqual([]);
  });
});

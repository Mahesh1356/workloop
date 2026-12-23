/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, createRoleSet, uniqueKey } from "../helpers/users";

type Roles = Awaited<ReturnType<typeof createRoleSet>>;
const BASE = process.env.WORKLOOP_TEST_URL ?? "http://localhost:3000";

let seq = 0;
async function rpc(token: string | null, method: string, params?: unknown) {
  const res = await fetch(`${BASE}/api/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++seq, method, ...(params ? { params } : {}) }),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
async function tool(token: string, name: string, args: Record<string, unknown> = {}) {
  const r = await rpc(token, "tools/call", { name, arguments: args });
  expect(r.status).toBe(200);
  const res = r.body.result;
  return { isError: !!res.isError, text: res.content[0].text as string, data: res.isError ? null : JSON.parse(res.content[0].text) };
}

describe("AI connection (MCP)", () => {
  let r: Roles;
  let version: number;
  let token = "";
  let tokenId = "";
  const setMcp = async (patch: Record<string, boolean>) => {
    const res = await r.admin.api.patch("/admin/mcp", { version, ...patch });
    expect(res.status).toBe(200);
    version = res.body.settings.version;
  };

  beforeAll(async () => {
    await admin.from("rate_limit_hits").delete().like("key", "signin:%");
    r = await createRoleSet();
    const s = await r.admin.api.get("/admin/mcp");
    expect(s.status).toBe(200);
    version = s.body.settings.version;
    if (s.body.settings.mcp_enabled || s.body.settings.mcp_read_only) await setMcp({ mcp_enabled: false, mcp_read_only: false });
  });
  afterAll(async () => {
    const s = await r.admin.api.get("/admin/mcp");
    version = s.body.settings.version;
    await r.admin.api.patch("/admin/mcp", { version, mcp_enabled: false, mcp_read_only: false });
    for (const rule of s.body.rules) await r.admin.api.del(`/admin/mcp?id=${rule.id}`);
  });

  it("is admin-only to configure, and off by default for tokens", async () => {
    expect((await r.member.api.get("/admin/mcp")).status).toBe(403);
    expect((await r.member.api.post("/profile/tokens", { name: "Claude" })).status).toBe(403);
  });

  it("makes a token shown once and never lists its secret", async () => {
    await setMcp({ mcp_enabled: true });
    const made = await r.member.api.post("/profile/tokens", { name: "Claude desktop" });
    expect(made.status).toBe(201);
    token = made.body.secret;
    tokenId = made.body.token.id;
    expect(token).toMatch(/^wl_pat_/);
    const list = await r.member.api.get("/profile/tokens");
    expect(JSON.stringify(list.body)).not.toContain(token);
    expect(list.body.access.allowed).toBe(true);
    const { data } = await admin.from("personal_access_tokens").select("token_hash").eq("id", tokenId).single();
    expect(data!.token_hash).not.toContain(token);
  });

  it("refuses missing or wrong tokens", async () => {
    expect((await rpc(null, "initialize")).status).toBe(401);
    expect((await rpc("wl_pat_notarealtokennotarealtoken12345", "initialize")).status).toBe(401);
  });

  it("speaks MCP: initialize, tools/list and notifications", async () => {
    const init = await rpc(token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    expect(init.status).toBe(200);
    expect(init.body.result.protocolVersion).toBe("2025-06-18");
    expect(init.body.result.serverInfo.name).toBe("workloop");
    const note = await fetch(`${BASE}/api/mcp`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) });
    expect(note.status).toBe(202);
    const tools = await rpc(token, "tools/list");
    const names = tools.body.result.tools.map((t: any) => t.name);
    expect(names).toEqual(expect.arrayContaining(["search", "get_ticket", "create_ticket", "update_ticket", "add_comment", "get_doc"]));
    expect((await fetch(`${BASE}/api/mcp`)).status).toBe(405);
  });

  it("creates, reads, updates and comments on tickets as the token's person", async () => {
    const p = await r.member.api.post("/projects", { key: uniqueKey("A"), name: "AI project" });
    const key = p.body.project.key;
    const created = await tool(token, "create_ticket", { project: key, title: "From the AI", description: "# Goal\n\n- one\n- [ ] two", priority: "high", assignee: "me" });
    expect(created.isError).toBe(false);
    const k = created.data.created.key;
    expect(created.data.created.assignee).toBeTruthy();

    const got = await tool(token, "get_ticket", { key: k });
    expect(got.data.description).toContain("# Goal");
    expect(got.data.description).toContain("- [ ] two");
    expect(got.data.priority).toBe("high");

    const done = await tool(token, "update_ticket", { key: k, status: "Done", title: "From the AI (done)" });
    expect(done.isError).toBe(false);
    expect(done.data.updated.status).toBe("Done");

    expect((await tool(token, "add_comment", { key: k, text: "Finished by the AI" })).isError).toBe(false);
    const again = await tool(token, "get_ticket", { key: k });
    expect(again.data.comments.at(-1).text).toBe("Finished by the AI");

    // history shows the person, not a robot
    const { data: item } = await admin.from("work_items").select("id").eq("title", "From the AI (done)").order("created_at", { ascending: false }).limit(1).single();
    const { data: log } = await admin.from("activity_log").select("actor_id").eq("work_item_id", item!.id);
    expect(log!.every((l) => l.actor_id === r.member.id)).toBe(true);

    const list = await tool(token, "list_tickets", { project: key, include_done: true });
    expect(list.data.tickets.map((t: any) => t.key)).toContain(k);
  });

  it("only sees what the person can see", async () => {
    const priv = await r.owner.api.post("/projects", { key: uniqueKey("P"), name: "Owner only", visibility: "private" });
    const key = priv.body.project.key;
    await r.owner.api.post(`/projects/${key}/items`, { title: "Secret" });
    const res = await tool(token, "get_ticket", { key: `${key}-1` });
    expect(res.isError).toBe(true);
    const list = await tool(token, "list_projects");
    expect(list.data.map((x: any) => x.key)).not.toContain(key);
  });

  it("read-only mode hides and refuses write tools", async () => {
    await setMcp({ mcp_read_only: true });
    const tools = await rpc(token, "tools/list");
    expect(tools.body.result.tools.map((t: any) => t.name)).not.toContain("create_ticket");
    const res = await tool(token, "create_ticket", { project: "WL", title: "nope" });
    expect(res.isError).toBe(true);
    expect(res.text).toMatch(/read-only/);
    await setMcp({ mcp_read_only: false });
  });

  it("follows per-person switches, the workspace switch and revocation", async () => {
    const rule = await r.admin.api.put("/admin/mcp", { user_id: r.member.id, allowed: false });
    expect(rule.status).toBe(201);
    expect((await rpc(token, "tools/list")).status).toBe(403);
    expect((await r.admin.api.del(`/admin/mcp?id=${rule.body.rule.id}`)).status).toBe(200);
    expect((await rpc(token, "tools/list")).status).toBe(200);

    await setMcp({ mcp_enabled: false });
    expect((await rpc(token, "tools/list")).status).toBe(403);
    await setMcp({ mcp_enabled: true });

    expect((await r.member.api.del(`/profile/tokens/${tokenId}`)).status).toBe(200);
    expect((await rpc(token, "tools/list")).status).toBe(401);
  });
});

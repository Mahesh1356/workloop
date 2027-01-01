/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, createRoleSet, uniqueKey } from "../helpers/users";
import { PNG_1x1 } from "./files-helpers";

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
    const made = await r.member.api.post("/profile/tokens", { name: "Claude desktop", scopes: ["read", "write"] });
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

  it("shows Workloop's logo to apps on MCP 2025-11-25, from its own address", async () => {
    const init = await rpc(token, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    const info = init.body.result.serverInfo as { title: string; websiteUrl: string; icons: { src: string; mimeType: string; sizes: string[] }[] };
    expect(info.title).toBe("Workloop");
    expect(info.websiteUrl).toBe(new URL(BASE).origin);
    expect(info.icons.map((i) => i.mimeType)).toEqual(["image/svg+xml", "image/png", "image/png"]);
    for (const icon of info.icons) {
      expect(new URL(icon.src).origin).toBe(new URL(BASE).origin);
      const res = await fetch(icon.src);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type") ?? "").toContain(icon.mimeType);
    }
    // Older protocol versions don't have the field, so it's left out for them.
    const old = await rpc(token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    expect(old.body.result.serverInfo.icons).toBeUndefined();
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

    // WL-31: the same ticket through a WQL query; a mistake comes back as a tool error
    const q = await tool(token, "query", { wql: `project = ${key} ORDER BY created DESC` });
    expect(q.data.kind).toBe("ticket");
    expect(q.data.tickets.map((t: any) => t.key)).toContain(k);
    const inList = await tool(token, "list_tickets", { project: key, include_done: true, wql: "ORDER BY created DESC" });
    expect(inList.data.tickets.map((t: any) => t.key)).toContain(k);
    const bad = await tool(token, "query", { wql: "statuz = Done" });
    expect(bad.isError).toBe(true);
  });

  it("attaches an image inline to a ticket and a doc with the same write token", async () => {
    const p = await r.member.api.post("/projects", { key: uniqueKey("I"), name: "AI images" });
    const space = (await r.member.api.post("/spaces", { name: "AI images" })).body.space;
    const images = [{ file_name: "example.png", mime_type: "image/png", base64: PNG_1x1.toString("base64"), alt_text: "Example screenshot" }];
    const ticket = await tool(token, "create_ticket", { project: p.body.project.key, title: "AI screenshot ticket", description: "Ticket text", images });
    const doc = await tool(token, "create_doc", { space_id: space.id, title: "AI screenshot doc", text: "Doc text", images });
    expect(ticket.isError).toBe(false);
    expect(doc.isError).toBe(false);

    for (const created of [ticket, doc]) {
      expect(created.data.images.failed).toEqual([]);
      expect(created.data.images.inline_error).toBeUndefined();
      expect(created.data.content_error).toBeUndefined();
      const [file] = created.data.images.attached;
      expect(file.url).toBe(`/api/v1/files/${file.id}`);
      const { data: stored } = await admin.from("attachments").select("status,uploaded_by,doc_id,work_item_id").eq("id", file.id).single();
      expect(stored).toMatchObject({ status: "ready", uploaded_by: r.member.id });
      if (created === doc) expect(stored?.doc_id).toBe(doc.data.created.id);
      else expect(stored?.work_item_id).toBeTruthy();
    }

    const readTicket = await tool(token, "get_ticket", { key: ticket.data.created.key });
    const readDoc = await tool(token, "get_doc", { doc_id: doc.data.created.id });
    expect(readTicket.data.description).toContain(`![Example screenshot](${ticket.data.images.attached[0].url})`);
    expect(readDoc.data.text).toContain(`![Example screenshot](${doc.data.images.attached[0].url})`);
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

  it("builds flows, checks WQL and edits dashboards as the person (1.0.0)", async () => {
    await setMcp({ mcp_enabled: true });
    const key = uniqueKey("AI");
    expect((await r.admin.api.post("/projects", { key, name: `AI flows ${key}`, visibility: "private", method: "kanban" })).status).toBe(201);
    expect((await r.admin.api.post(`/projects/${key}/members`, { user_id: r.member.id, role: "admin" })).status).toBe(201);

    const ref = await tool(token, "flow_reference", { project: key });
    expect(ref.isError, ref.text).toBe(false);
    const done = ref.data.project.statuses.find((x: any) => x.group === "done");
    expect(done).toBeTruthy();
    const graph = {
      nodes: [
        { id: "trigger_1", type: "trigger", position: { x: 0, y: 0 }, trigger: { kind: "item.created" } },
        { id: "action_2", type: "action", position: { x: 0, y: 160 }, action: { kind: "set_status", statusId: done.id } },
      ],
      edges: [{ id: "e1", source: "trigger_1", target: "action_2", sourceHandle: null }],
    };
    const made = await tool(token, "create_flow", { project: key, name: "Close new tickets", graph });
    expect(made.isError, made.text).toBe(false);
    expect(made.data.created.on).toBe(false);
    const flowId = made.data.created.id;
    const listed = await tool(token, "list_flows", { project: key });
    expect(listed.data.flows[0]).toMatchObject({ id: flowId, on: false, made_by_ai: true });
    expect((await tool(token, "flow_dry_run", { flow_id: flowId })).text).toMatch(/no tickets/);
    const t = await tool(token, "create_ticket", { project: key, title: "Try the flow" });
    const dry = await tool(token, "flow_dry_run", { flow_id: flowId, ticket: t.data.created.key });
    expect(dry.isError, dry.text).toBe(false);
    expect(dry.data.steps.length).toBeGreaterThan(0);

    // The AI can't turn flows on until an admin allows it, and then only with the person's yes.
    const refused = await tool(token, "set_flow_on", { flow_id: flowId, enabled: true, confirm: true });
    expect(refused.isError).toBe(true);
    const s = await r.admin.api.get("/admin/automations");
    const on = await r.admin.api.patch("/admin/automations", { version: s.body.settings.version, automations_ai_can_enable: true });
    expect(on.status).toBe(200);
    expect((await tool(token, "set_flow_on", { flow_id: flowId, enabled: true })).isError).toBe(true);
    const yes = await tool(token, "set_flow_on", { flow_id: flowId, enabled: true, confirm: true });
    expect(yes.isError, yes.text).toBe(false);
    expect(yes.data.on).toBe(true);
    // A change to a flow that's on waits as a draft.
    const edit = await tool(token, "update_flow", { flow_id: flowId, graph: { ...graph, nodes: graph.nodes.map((n) => ({ ...n })) } });
    expect(edit.data.saved_as_draft).toBe(true);
    await r.admin.api.patch("/admin/automations", { version: on.body.settings.version, automations_ai_can_enable: false });
    // Both switches live on the workspace settings row, so pick up its new version.
    version = (await r.admin.api.get("/admin/mcp")).body.settings.version;

    const bad = await tool(token, "check_wql", { wql: "status = " });
    expect(bad.data.valid).toBe(false);
    const good = await tool(token, "check_wql", { wql: `project = ${key}` });
    expect(good.data).toMatchObject({ valid: true, kind: "ticket" });
    const grouped = await tool(token, "group_tickets", { wql: `project = ${key}`, by: "status" });
    expect(grouped.isError, grouped.text).toBe(false);

    const dash = await tool(token, "list_dashboards");
    const mine = dash.data.dashboards.find((d: any) => d.mine);
    const added = await tool(token, "add_widget", { dashboard_id: mine.id, template: "open_by_assignee" });
    expect(added.isError, added.text).toBe(false);
    expect(added.data.added).toMatchObject({ kind: "wql_chart", by: "assignee" });
    // A dashboard nobody has arranged keeps its classic grid; a given place arranges it, and is kept.
    expect(added.data.added.layout).toBeUndefined();
    const tile = await tool(token, "add_widget", { dashboard_id: mine.id, kind: "wql_chart", chart: "number", wql: `project = ${key}`, layout: { x: 9, y: 0, w: 3, height: 160 } });
    expect(tile.isError, tile.text).toBe(false);
    expect(tile.data.added).toMatchObject({ layout: { x: 9, y: 0, w: 3, height: 160 }, size: "s" });
    const changed = await tool(token, "update_widget", { dashboard_id: mine.id, widget_id: added.data.added.id, chart: "donut", layout: { x: 0, y: 0, w: 12 } });
    expect(changed.data.updated).toMatchObject({ chart: "donut", size: "xl", layout: { w: 12 } });
    await tool(token, "update_widget", { dashboard_id: mine.id, widget_id: tile.data.added.id, remove: true });
    const removed = await tool(token, "update_widget", { dashboard_id: mine.id, widget_id: added.data.added.id, remove: true });
    expect(removed.isError).toBe(false);
  });

  it("personal tokens work over plain REST too, with the same permissions (1.0.0)", async () => {
    await setMcp({ mcp_enabled: true });
    const call = (path: string, init: RequestInit = {}, t = token) =>
      fetch(`${BASE}/api/v1${path}`, { ...init, headers: { authorization: `Bearer ${t}`, "content-type": "application/json", ...(init.headers ?? {}) } });
    const me = await call("/me");
    expect(me.status).toBe(200);
    expect((await me.json()).user.email).toBe(r.member.email);
    // Sign-in, tokens and secrets stay out of reach.
    expect((await call("/profile/tokens")).status).toBe(403);
    // A read-only token can't change anything.
    const ro = await r.member.api.post("/profile/tokens", { name: "Reports", scopes: ["read"] });
    const key = uniqueKey("RT");
    expect((await call("/projects", { method: "POST", body: JSON.stringify({ key, name: "x", visibility: "private", method: "kanban" }) }, ro.body.secret)).status).toBe(403);
    expect((await call("/me", {}, "wl_pat_notarealtokennotarealtoken12345")).status).toBe(401);
    await r.member.api.del(`/profile/tokens/${ro.body.token.id}`);
  });

  it("workspace read-only mode keeps the tool list but refuses changes", async () => {
    await setMcp({ mcp_read_only: true });
    const tools = await rpc(token, "tools/list");
    expect(tools.body.result.tools.map((t: any) => t.name)).toContain("create_ticket");
    const viaApi = await tool(token, "api_request", { method: "POST", path: "/projects", body: { key: "RO", name: "nope" } });
    expect(viaApi.isError).toBe(true);
    expect(viaApi.text).toMatch(/read-only/);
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

describe("AI connection: every action, by token permission", () => {
  let r: Roles;
  let version: number;
  let full = "";
  let readOnly = "";
  let key = "";

  beforeAll(async () => {
    await admin.from("rate_limit_hits").delete().like("key", "signin:%");
    r = await createRoleSet();
    const s = await r.admin.api.get("/admin/mcp");
    version = s.body.settings.version;
    const on = await r.admin.api.patch("/admin/mcp", { version, mcp_enabled: true, mcp_read_only: false });
    version = on.body.settings.version;
    full = (await r.member.api.post("/profile/tokens", { name: "Full", scopes: ["read", "write", "delete"] })).body.secret;
    const ro = await r.member.api.post("/profile/tokens", { name: "Reader", scopes: ["read"] });
    expect(ro.body.token.scopes).toEqual(["read"]);
    readOnly = ro.body.secret;
    key = (await r.member.api.post("/projects", { key: uniqueKey("F"), name: "Full access" })).body.project.key;
  });
  afterAll(async () => {
    const s = await r.admin.api.get("/admin/mcp");
    await r.admin.api.patch("/admin/mcp", { version: s.body.settings.version, mcp_enabled: false });
  });

  it("lists tools by the token's permissions", async () => {
    const ro = (await rpc(readOnly, "tools/list")).body.result.tools.map((t: any) => t.name);
    expect(ro).toEqual(expect.arrayContaining(["get_ticket", "api_reference", "api_request"]));
    expect(ro).not.toContain("create_ticket");
    expect(ro).not.toContain("delete_ticket");
    const all = (await rpc(full, "tools/list")).body.result.tools.map((t: any) => t.name);
    expect(all).toEqual(expect.arrayContaining(["create_ticket", "delete_ticket", "create_doc", "update_doc", "delete_doc"]));
  });

  it("describes the whole API with inputs", async () => {
    const list = await tool(full, "api_reference", { search: "sprint" });
    expect(list.data.some((x: any) => x.path === "/projects/[key]/sprints" && x.method === "POST")).toBe(true);
    expect(list.data.some((x: any) => x.path.startsWith("/auth"))).toBe(false);
    const one = await tool(full, "api_reference", { path: "/projects/[key]/labels", method: "POST" });
    expect(one.data[0].body.properties.name).toBeTruthy();
  });

  it("walks the API as a tree: groups, then one group's actions, then inputs", async () => {
    const top = await tool(readOnly, "api_reference", {});
    expect(top.isError).toBe(false);
    const ids = top.data.groups.map((g: any) => g.group);
    expect(ids).toEqual(expect.arrayContaining(["tickets", "docs", "planning", "projects"]));
    expect(top.data.groups.every((g: any) => g.actions > 0)).toBe(true);
    // The groups answer is small: no action list in it.
    expect(JSON.stringify(top.data).length).toBeLessThan(4000);

    const docs = await tool(readOnly, "api_reference", { group: "docs" });
    expect(docs.data.actions.some((a: any) => a.path === "/docs/[id]/content" && a.method === "POST")).toBe(true);
    expect(docs.data.actions.some((a: any) => a.path.startsWith("/projects"))).toBe(false);
    const content = await tool(readOnly, "api_reference", { path: "/docs/[id]/content", method: "POST" });
    expect(content.data[0].body.properties.content.description).toContain("tableRow");
    // Ticket descriptions and comments carry the same guide.
    const comment = await tool(readOnly, "api_reference", { path: "/items/[id]/comments", method: "POST" });
    expect(JSON.stringify(comment.data[0].body)).toContain("tableRow");
    const ticket = await tool(readOnly, "api_reference", { path: "/items/[id]", method: "PATCH" });
    expect(JSON.stringify(ticket.data[0].body)).toContain("tableRow");

    const wrong = await tool(readOnly, "api_reference", { group: "nope" });
    expect(wrong.isError).toBe(true);
  });

  it("runs any action through api_request, within the token's permissions", async () => {
    const label = await tool(full, "api_request", { method: "POST", path: `/projects/${key}/labels`, body: { name: "ai-made", color: "#64748b" } });
    expect(label.isError).toBe(false);
    expect(label.data.status).toBe(201);
    const sprint = await tool(full, "api_request", { method: "POST", path: `/projects/${key}/sprints`, body: { name: "AI sprint" } });
    expect(sprint.isError).toBe(false);
    const sprints = await tool(readOnly, "api_request", { method: "GET", path: `/projects/${key}/sprints` });
    expect(JSON.stringify(sprints.data)).toContain("AI sprint");

    const refused = await tool(readOnly, "api_request", { method: "POST", path: `/projects/${key}/labels`, body: { name: "nope", color: "#64748b" } });
    expect(refused.isError).toBe(true);
    expect(refused.text).toMatch(/only read/);

    // the app's own permission checks still apply (members can't invite people)
    const invite = await tool(full, "api_request", { method: "POST", path: "/invites", body: { role: "member" } });
    expect(invite.isError).toBe(true);
    // sign-in, tokens and other secrets are never reachable
    expect((await tool(full, "api_request", { method: "POST", path: "/profile/tokens", body: { name: "x" } })).isError).toBe(true);
    expect((await tool(full, "api_request", { method: "GET", path: "/auth/mfa" })).isError).toBe(true);
  });

  it("never does more than the token owner's role allows", async () => {
    // A Viewer on someone else's project: the full token still can't create tickets there.
    const other = (await r.admin.api.post("/projects", { key: uniqueKey("V"), name: "Viewer here", visibility: "private" })).body.project;
    const viewerRole = (await r.admin.api.get("/roles")).body.roles.find((x: any) => x.scope === "project" && x.key === "viewer");
    expect((await r.admin.api.post(`/projects/${other.key}/members`, { user_id: r.member.id, role_id: viewerRole.id })).status).toBe(201);
    const made = await tool(full, "create_ticket", { project: other.key, title: "Should not exist" });
    expect(made.isError).toBe(true);
    expect(made.text).toMatch(/access|role/);
  });

  it("creates, edits, reads and trashes docs and tickets", async () => {
    const space = (await r.member.api.post("/spaces", { name: "AI space" })).body.space;
    const made = await tool(full, "create_doc", { space_id: space.id, title: "Plan", text: "# Goals\n\n- ship\n- [ ] test" });
    expect(made.isError).toBe(false);
    const id = made.data.created.id;
    expect((await tool(full, "get_doc", { doc_id: id })).data.text).toContain("- [ ] test");
    expect((await tool(full, "update_doc", { doc_id: id, text: "Rewritten by the AI", title: "Plan v2" })).isError).toBe(false);
    const after = await tool(readOnly, "get_doc", { doc_id: id });
    expect(after.data.text).toBe("Rewritten by the AI");
    expect(after.data.title).toBe("Plan v2");
    expect((await tool(readOnly, "delete_doc", { doc_id: id })).isError).toBe(true);
    expect((await tool(full, "delete_doc", { doc_id: id })).isError).toBe(false);

    const t = await tool(full, "create_ticket", { project: key, title: "To delete" });
    expect((await tool(full, "delete_ticket", { key: t.data.created.key })).isError).toBe(false);
  });
});

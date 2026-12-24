/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash, randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import { admin, createRoleSet, createUser, uniqueKey, type TestUser } from "../helpers/users";

/**
 * "Sign in with Workloop" for AI apps, end to end, with fake apps standing in
 * for Claude and ChatGPT: discovery, registration (dynamic and by metadata
 * address), the consent screen's API, PKCE, tokens, refresh rotation, /api/mcp
 * with the app's token, scopes, removal and the admin switches.
 *
 * The metadata-address client is served from this computer, which the dev
 * server allows only with WORKLOOP_OAUTH_ALLOW_LOCAL_CLIENTS=1 (never in production).
 */

type Roles = Awaited<ReturnType<typeof createRoleSet>>;
const BASE = process.env.WORKLOOP_TEST_URL ?? "http://localhost:3000";
const RESOURCE = `${BASE}/api/mcp`;
const CALLBACK = "https://app.example.test/oauth/callback";

const pkce = () => {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};

async function form(path: string, body: Record<string, string>, headers: Record<string, string> = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
    body: new URLSearchParams(body).toString(),
  });
  return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
}

let seq = 0;
async function mcp(token: string | null, method: string, params?: unknown) {
  const res = await fetch(`${BASE}/api/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++seq, method, ...(params ? { params } : {}) }),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
}
const tool = async (token: string, name: string, args: Record<string, unknown> = {}) => {
  const r = await mcp(token, "tools/call", { name, arguments: args });
  return { status: r.status, isError: !!r.body?.result?.isError, text: r.body?.result?.content?.[0]?.text as string | undefined };
};

function authorizeQs(p: Record<string, string | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v !== undefined) sp.set(k, v);
  return sp.toString();
}

/** Run the browser part as a signed-in person: check the request, then Allow with these scopes. */
async function signIn(user: TestUser, clientId: string, opts: { redirect?: string; scopes?: string[]; scope?: string; state?: string } = {}) {
  const { verifier, challenge } = pkce();
  const params = {
    response_type: "code",
    client_id: clientId,
    redirect_uri: opts.redirect ?? CALLBACK,
    code_challenge: challenge,
    code_challenge_method: "S256",
    scope: opts.scope ?? "read write delete offline_access",
    state: opts.state ?? "st-" + Math.random().toString(36).slice(2),
    resource: RESOURCE,
  };
  const check = await user.api.get(`/oauth/authorize?${authorizeQs(params)}`);
  const allow = await user.api.post("/oauth/authorize", { ...params, decision: "allow", scopes: opts.scopes ?? ["read", "write"] });
  const url = allow.body?.redirect ? new URL(allow.body.redirect) : null;
  return { check, allow, url, verifier, params };
}

async function exchange(clientId: string, code: string, verifier: string, extra: Record<string, string> = {}) {
  return form("/api/oauth/token", { grant_type: "authorization_code", client_id: clientId, code, code_verifier: verifier, redirect_uri: CALLBACK, resource: RESOURCE, ...extra });
}

describe("Sign in with Workloop for AI apps (OAuth)", () => {
  let r: Roles;
  let clientId = "";
  let access = "";
  let refresh = "";
  let cimd: Server;
  const CIMD_PORT = 4591;
  const CIMD_ID = `http://127.0.0.1:${CIMD_PORT}/oauth/client.json`;

  const setMcp = async (patch: Record<string, boolean>) => {
    const s = await r.admin.api.get("/admin/mcp");
    const res = await r.admin.api.patch("/admin/mcp", { version: s.body.settings.version, ...patch });
    expect(res.status).toBe(200);
  };

  beforeAll(async () => {
    await admin.from("rate_limit_hits").delete().like("key", "signin:%");
    await admin.from("rate_limit_hits").delete().like("key", "oauth_%");
    r = await createRoleSet();
    await setMcp({ mcp_enabled: true, mcp_read_only: false });
    // A fake app that identifies itself by a metadata address (like Claude Code and ChatGPT do).
    cimd = createServer((req, res) => {
      if (req.url === "/oauth/client.json") {
        res.writeHead(200, { "content-type": "application/json" }).end(
          JSON.stringify({ client_id: CIMD_ID, client_name: "Claude Code", redirect_uris: ["http://localhost/callback", "http://127.0.0.1/callback"], token_endpoint_auth_method: "none" }),
        );
      } else if (req.url === "/oauth/wrong.json") {
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ client_id: "https://evil.example/x", client_name: "Evil", redirect_uris: [CALLBACK] }));
      } else res.writeHead(404).end();
    });
    await new Promise<void>((ok) => cimd.listen(CIMD_PORT, "127.0.0.1", () => ok()));
  });
  afterAll(async () => {
    await new Promise<void>((ok) => cimd.close(() => ok()));
    const s = await r.admin.api.get("/admin/mcp");
    for (const rule of s.body.rules) await r.admin.api.del(`/admin/mcp?id=${rule.id}`);
    await r.admin.api.patch("/admin/mcp", { version: s.body.settings.version, mcp_enabled: false, mcp_read_only: false });
  });

  it("points AI apps to the sign-in: 401 challenge and both metadata documents", async () => {
    const res = await mcp(null, "initialize");
    expect(res.status).toBe(401);
    const challenge = res.headers.get("www-authenticate") ?? "";
    expect(challenge).toContain(`resource_metadata="${BASE}/.well-known/oauth-protected-resource/api/mcp"`);
    expect(challenge).toContain('scope="read write delete"');

    const prm = await (await fetch(`${BASE}/.well-known/oauth-protected-resource/api/mcp`)).json();
    expect(prm.resource).toBe(RESOURCE);
    expect(prm.authorization_servers).toEqual([BASE]);
    expect((await (await fetch(`${BASE}/.well-known/oauth-protected-resource`)).json()).resource).toBe(RESOURCE);

    const as = await (await fetch(`${BASE}/.well-known/oauth-authorization-server`)).json();
    expect(as.issuer).toBe(BASE);
    expect(as.code_challenge_methods_supported).toEqual(["S256"]);
    expect(as.client_id_metadata_document_supported).toBe(true);
    expect(as.token_endpoint_auth_methods_supported).toContain("none");
    expect(as.authorization_response_iss_parameter_supported).toBe(true);
    expect(as.registration_endpoint).toBe(`${BASE}/api/oauth/register`);
    expect(as.scopes_supported).toContain("offline_access");
  });

  it("registers an app (dynamic client registration) and refuses bad return addresses", async () => {
    const bad = await fetch(`${BASE}/api/oauth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "x", redirect_uris: ["http://evil.example/cb"] }) });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBe("invalid_redirect_uri");
    const res = await fetch(`${BASE}/api/oauth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_name: "Claude", redirect_uris: [CALLBACK], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"] }),
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.client_id).toMatch(/^wl_client_/);
    expect(body.client_secret).toBeUndefined();
    clientId = body.client_id;
  });

  it("the consent screen's API checks the request and needs a signed-in person", async () => {
    const { challenge } = pkce();
    const q = authorizeQs({ response_type: "code", client_id: clientId, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: "S256", scope: "read write delete", state: "s1", resource: RESOURCE });
    const anon = await r.anon.get(`/oauth/authorize?${q}`);
    expect(anon.status).toBe(200);
    expect(anon.body.signed_in).toBe(false);
    const seen = await r.member.api.get(`/oauth/authorize?${q}`);
    expect(seen.body.app).toMatchObject({ name: "Claude", redirect_host: "app.example.test", local: false });
    expect(seen.body.requested).toEqual(["read", "write", "delete"]);
    expect(seen.body.access.allowed).toBe(true);
    // Allow needs a session.
    expect((await r.anon.post("/oauth/authorize", { response_type: "code", client_id: clientId, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: "S256", decision: "allow" })).status).toBe(401);
  });

  it("refuses unknown apps and return addresses on the page, and sends other mistakes back to the app", async () => {
    const { challenge } = pkce();
    const base = { response_type: "code", client_id: clientId, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: "S256", state: "s2" };
    expect((await r.member.api.get(`/oauth/authorize?${authorizeQs({ ...base, client_id: "wl_client_nope" })}`)).status).toBe(400);
    expect((await r.member.api.get(`/oauth/authorize?${authorizeQs({ ...base, redirect_uri: "https://evil.example/cb" })}`)).status).toBe(400);
    const noPkce = await r.member.api.get(`/oauth/authorize?${authorizeQs({ ...base, code_challenge: undefined })}`);
    const u1 = new URL(noPkce.body.error_redirect);
    expect(u1.origin + u1.pathname).toBe(CALLBACK);
    expect(u1.searchParams.get("error")).toBe("invalid_request");
    expect(u1.searchParams.get("state")).toBe("s2");
    expect(u1.searchParams.get("iss")).toBe(BASE);
    const plain = await r.member.api.get(`/oauth/authorize?${authorizeQs({ ...base, code_challenge_method: "plain" })}`);
    expect(new URL(plain.body.error_redirect).searchParams.get("error")).toBe("invalid_request");
    const other = await r.member.api.get(`/oauth/authorize?${authorizeQs({ ...base, resource: "https://other.example/api/mcp" })}`);
    expect(new URL(other.body.error_redirect).searchParams.get("error")).toBe("invalid_target");
    const deny = await r.member.api.post("/oauth/authorize", { ...base, decision: "deny" });
    const d = new URL(deny.body.redirect);
    expect(d.searchParams.get("error")).toBe("access_denied");
    expect(d.searchParams.get("code")).toBeNull();
  });

  it("Allow gives a one-time code; PKCE and the code are checked; tokens work on /api/mcp", async () => {
    const s = await signIn(r.member, clientId, { scopes: ["read", "write"], state: "abc" });
    expect(s.allow.status).toBe(200);
    expect(s.url!.origin + s.url!.pathname).toBe(CALLBACK);
    expect(s.url!.searchParams.get("state")).toBe("abc");
    expect(s.url!.searchParams.get("iss")).toBe(BASE);
    const code = s.url!.searchParams.get("code")!;
    expect(code).toMatch(/^wl_oac_/);

    // A wrong verifier is refused, and the code is used up by the try: get a fresh one.
    expect((await exchange(clientId, code, pkce().verifier)).body.error).toBe("invalid_grant");
    const s2 = await signIn(r.member, clientId, { scopes: ["read", "write"] });
    const code2 = s2.url!.searchParams.get("code")!;
    expect((await exchange("wl_client_other", code2, s2.verifier)).status).toBe(401);
    const ok = await exchange(clientId, code2, s2.verifier);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toContain("no-store");
    expect(ok.body).toMatchObject({ token_type: "Bearer", expires_in: 3600, scope: "read write" });
    expect(ok.body.access_token).toMatch(/^wl_oat_/);
    expect(ok.body.refresh_token).toMatch(/^wl_ort_/);
    access = ok.body.access_token;
    refresh = ok.body.refresh_token;
    // The code works once.
    expect((await exchange(clientId, code2, s2.verifier)).body.error).toBe("invalid_grant");

    const init = await mcp(access, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "fake", version: "1" } });
    expect(init.status).toBe(200);
    expect(init.body.result.protocolVersion).toBe("2025-11-25");
    const who = await tool(access, "whoami");
    expect(who.isError).toBe(false);
    expect(who.text).toContain(r.member.email);
    const p = await r.member.api.post("/projects", { key: uniqueKey("O"), name: "OAuth project" });
    const made = await tool(access, "create_ticket", { project: p.body.project.key, title: "Made by Claude over OAuth" });
    expect(made.isError).toBe(false);
    const key = JSON.parse(made.text!).created.key;
    // No Delete permission was allowed.
    const del = await tool(access, "delete_ticket", { key });
    expect(del.isError).toBe(true);
    expect(del.text).toContain("Connected apps");
    // The app's token is only for the AI connection, not the app's own API.
    const v1 = await fetch(`${BASE}/api/v1/me`, { headers: { authorization: `Bearer ${access}` } });
    expect(v1.status).toBe(401);
    // A wrong token gets the challenge again.
    const wrong = await mcp("wl_oat_" + "x".repeat(43), "initialize");
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get("www-authenticate")).toContain('error="invalid_token"');
  });

  it("refresh tokens rotate: the old one stops, the new pair works", async () => {
    const next = await form("/api/oauth/token", { grant_type: "refresh_token", client_id: clientId, refresh_token: refresh, resource: RESOURCE });
    expect(next.status).toBe(200);
    expect(next.body.refresh_token).not.toBe(refresh);
    const again = await form("/api/oauth/token", { grant_type: "refresh_token", client_id: clientId, refresh_token: refresh });
    expect(again.status).toBe(400);
    expect(again.body.error).toBe("invalid_grant");
    access = next.body.access_token;
    refresh = next.body.refresh_token;
    expect((await mcp(access, "tools/list")).status).toBe(200);
    expect((await form("/api/oauth/token", { grant_type: "client_credentials", client_id: clientId })).body.error).toBe("unsupported_grant_type");
  });

  it("lists the app in Profile and the admin page; Remove stops it at once", async () => {
    const list = await r.member.api.get("/profile/apps");
    expect(list.status).toBe(200);
    const app = list.body.apps.find((a: any) => a.app_name === "Claude");
    expect(app).toMatchObject({ redirect_host: "app.example.test", scopes: ["read", "write"] });
    expect(JSON.stringify(list.body)).not.toContain("wl_oat_");
    // Someone else can't remove it.
    expect((await r.member2.api.del(`/profile/apps/${app.id}`)).status).toBe(404);
    const adminView = await r.admin.api.get("/admin/mcp");
    expect(adminView.body.tokens.find((t: any) => t.user_id === r.member.id)).toMatchObject({ apps: expect.any(Number), can_write: true });

    expect((await r.member.api.del(`/profile/apps/${app.id}`)).status).toBe(200);
    expect((await mcp(access, "tools/list")).status).toBe(401);
    expect((await form("/api/oauth/token", { grant_type: "refresh_token", client_id: clientId, refresh_token: refresh })).body.error).toBe("invalid_grant");
    const { data: log } = await admin.from("activity_log").select("action,after").eq("entity_type", "oauth_grants").eq("entity_id", app.id);
    expect((log ?? []).map((l: any) => l.action).sort()).toEqual(["insert", "update"]);
  });

  it("works with an app that identifies itself by a metadata address, on any local port", async () => {
    const { verifier, challenge } = pkce();
    const redirect = "http://localhost:53682/callback";
    const params = { response_type: "code", client_id: CIMD_ID, redirect_uri: redirect, code_challenge: challenge, code_challenge_method: "S256", scope: "read", resource: RESOURCE };
    const seen = await r.member.api.get(`/oauth/authorize?${authorizeQs(params)}`);
    expect(seen.status).toBe(200);
    expect(seen.body.app).toMatchObject({ name: "Claude Code", local: true, client_host: `127.0.0.1:${CIMD_PORT}` });
    expect(seen.body.requested).toEqual(["read"]);
    // Not a registered path, even on localhost.
    expect((await r.member.api.get(`/oauth/authorize?${authorizeQs({ ...params, redirect_uri: "http://localhost:53682/other" })}`)).status).toBe(400);
    const allow = await r.member.api.post("/oauth/authorize", { ...params, decision: "allow", scopes: ["read"] });
    const code = new URL(allow.body.redirect).searchParams.get("code")!;
    const tok = await form("/api/oauth/token", { grant_type: "authorization_code", client_id: CIMD_ID, code, code_verifier: verifier, redirect_uri: redirect });
    expect(tok.status).toBe(200);
    expect(tok.body.scope).toBe("read");
    const write = await tool(tok.body.access_token, "create_ticket", { project: "NOPE", title: "x" });
    expect(write.isError).toBe(true);
    // A metadata document whose client_id doesn't match its address is refused.
    const wrong = `http://127.0.0.1:${CIMD_PORT}/oauth/wrong.json`;
    expect((await r.member.api.get(`/oauth/authorize?${authorizeQs({ ...params, client_id: wrong })}`)).status).toBe(400);
  });

  it("registers the editors the way they really do (Grok Build/Cursor, VS Code, Antigravity) and returns to their own addresses", async () => {
    const editors = [
      { name: "Cursor", uris: ["cursor://anysphere.cursor-mcp/oauth/callback", "https://www.cursor.com/agents/mcp/oauth/callback", "http://localhost:8787/callback"], use: "cursor://anysphere.cursor-mcp/oauth/callback", host: "cursor://anysphere.cursor-mcp", local: true },
      { name: "Visual Studio Code", uris: ["http://127.0.0.1:33418", "https://vscode.dev/redirect"], use: "http://127.0.0.1:33418", host: "127.0.0.1:33418", local: true },
      { name: "Antigravity", uris: ["https://antigravity.google/oauth-callback"], use: "https://antigravity.google/oauth-callback", host: "antigravity.google", local: false },
    ];
    for (const e of editors) {
      const reg = await fetch(`${BASE}/api/oauth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: e.name, redirect_uris: e.uris, token_endpoint_auth_method: "none" }) });
      expect(reg.status, e.name).toBe(201);
      const id = (await reg.json()).client_id;
      const { verifier, challenge } = pkce();
      const params = { response_type: "code", client_id: id, redirect_uri: e.use, code_challenge: challenge, code_challenge_method: "S256", scope: "read write", state: "e", resource: RESOURCE };
      const seen = await r.member.api.get(`/oauth/authorize?${authorizeQs(params)}`);
      expect(seen.body.app, e.name).toMatchObject({ name: e.name, redirect_host: e.host, local: e.local });
      const allow = await r.member.api.post("/oauth/authorize", { ...params, decision: "allow", scopes: ["read", "write"] });
      const back = new URL(allow.body.redirect);
      expect(back.href.startsWith(e.use), e.name).toBe(true);
      const tok = await form("/api/oauth/token", { grant_type: "authorization_code", client_id: id, code: back.searchParams.get("code")!, code_verifier: verifier, redirect_uri: e.use });
      expect(tok.status, e.name).toBe(200);
      expect((await mcp(tok.body.access_token, "tools/list")).status, e.name).toBe(200);
    }
    // Schemes a page could abuse are refused.
    const bad = await fetch(`${BASE}/api/oauth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "x", redirect_uris: ["javascript://x/%0aalert(1)"] }) });
    expect(bad.status).toBe(400);
  });

  it("follows the admin switches: off for a person, read-only for everyone", async () => {
    const s = await signIn(r.member2, clientId, { scopes: ["read", "write"] });
    const tok = await exchange(clientId, s.url!.searchParams.get("code")!, s.verifier);
    const t = tok.body.access_token;
    await setMcp({ mcp_read_only: true });
    const ro = await tool(t, "create_ticket", { project: "NOPE", title: "x" });
    expect(ro.isError).toBe(true);
    await setMcp({ mcp_read_only: false });
    const rule = await r.admin.api.put("/admin/mcp", { user_id: r.member2.id, allowed: false });
    expect([200, 201]).toContain(rule.status);
    expect((await mcp(t, "tools/list")).status).toBe(403);
    const blocked = await signIn(r.member2, clientId);
    expect(blocked.check.body.access.allowed).toBe(false);
    expect(blocked.allow.status).toBe(403);
    await r.admin.api.del(`/admin/mcp?id=${rule.body.rule.id}`);
    expect((await mcp(t, "tools/list")).status).toBe(200);
  });

  it("Sign out everywhere, a password change and turning an account off disconnect every app", async () => {
    const connect = async (u: TestUser) => {
      const s = await signIn(u, clientId);
      return (await exchange(clientId, s.url!.searchParams.get("code")!, s.verifier)).body.access_token as string;
    };
    await admin.from("rate_limit_hits").delete().like("key", "signin:%");
    const a = await createUser("member", "oauth-a");
    const ta = await connect(a);
    expect((await mcp(ta, "tools/list")).status).toBe(200);
    expect((await a.api.post("/profile/sign-out-all")).status).toBe(200);
    expect((await mcp(ta, "tools/list")).status).toBe(401);

    await admin.from("rate_limit_hits").delete().like("key", "signin:%");
    const b = await createUser("member", "oauth-b");
    const tb = await connect(b);
    const pw = await b.api.post("/profile/password", { current: b.password, password: "another-password-456" });
    expect(pw.status).toBe(200);
    expect(pw.body.appsDisconnected).toBe(1);
    expect((await mcp(tb, "tools/list")).status).toBe(401);

    await admin.from("rate_limit_hits").delete().like("key", "signin:%");
    const c = await createUser("member", "oauth-c");
    const tc = await connect(c);
    await admin.from("profiles").update({ deactivated_at: new Date().toISOString() }).eq("user_id", c.id);
    expect((await mcp(tc, "tools/list")).status).toBe(401);
    const { data } = await admin.from("oauth_grants").select("revoked_reason").eq("user_id", c.id);
    expect(data!.map((g: any) => g.revoked_reason)).toEqual(["deactivated"]);
  });

  it("the app can hand its token back (revocation)", async () => {
    const s = await signIn(r.owner, clientId);
    const tok = await exchange(clientId, s.url!.searchParams.get("code")!, s.verifier);
    const res = await form("/api/oauth/revoke", { client_id: clientId, token: tok.body.refresh_token });
    expect(res.status).toBe(200);
    expect((await mcp(tok.body.access_token, "tools/list")).status).toBe(401);
  });

  it("a confidential app must send its secret", async () => {
    const reg = await fetch(`${BASE}/api/oauth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_name: "ChatGPT", redirect_uris: [CALLBACK], token_endpoint_auth_method: "client_secret_post" }),
    });
    const c = await reg.json();
    expect(c.client_secret).toMatch(/^wl_ocs_/);
    const s = await signIn(r.owner, c.client_id);
    const code = s.url!.searchParams.get("code")!;
    expect((await exchange(c.client_id, code, s.verifier)).status).toBe(401);
    const basic = Buffer.from(`${c.client_id}:${c.client_secret}`).toString("base64");
    const s2 = await signIn(r.owner, c.client_id);
    const ok = await form("/api/oauth/token", { grant_type: "authorization_code", code: s2.url!.searchParams.get("code")!, code_verifier: s2.verifier, redirect_uri: CALLBACK }, { authorization: `Basic ${basic}` });
    expect(ok.status).toBe(200);
  });
});

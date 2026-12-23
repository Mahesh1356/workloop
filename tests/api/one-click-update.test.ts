/* A fake GitHub on 127.0.0.1:4557 stands in for api.github.com (see src/lib/server/github-update.ts). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { admin, type TestUser } from "../helpers/users";
import { user } from "./integrations-fixtures";

const GOOD = "github_pat_goodtoken0123456789abcdefABCDEF";
const READONLY = "github_pat_readonly0123456789abcdefABCDEF";
const REPO = "acme/workloop";
const dispatched: { version: string; upstream: string; ref: string }[] = [];

const server: Server = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const auth = req.headers.authorization ?? "";
    const send = (status: number, body?: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(body === undefined ? "" : JSON.stringify(body));
    };
    if (auth !== `Bearer ${GOOD}` && auth !== `Bearer ${READONLY}`) return send(401, { message: "Bad credentials" });
    const url = req.url ?? "";
    if (!url.startsWith(`/repos/${REPO}`) && !url.startsWith("/repos/acme/no-workflow")) return send(404, { message: "Not Found" });
    if (url === `/repos/${REPO}`) return send(200, { full_name: REPO, default_branch: "main" });
    if (url === `/repos/${REPO}/actions/workflows/update-workloop.yml`) return send(200, { id: 1, path: ".github/workflows/update-workloop.yml" });
    if (url === "/repos/acme/no-workflow") return send(200, { full_name: "acme/no-workflow", default_branch: "main" });
    if (url === `/repos/${REPO}/actions/workflows/update-workloop.yml/dispatches` && req.method === "POST") {
      if (auth === `Bearer ${READONLY}`) return send(403, { message: "Resource not accessible by personal access token" });
      const b = JSON.parse(raw);
      dispatched.push({ ...b.inputs, ref: b.ref });
      return send(200, { workflow_run_id: 77, html_url: `https://github.com/${REPO}/actions/runs/77` });
    }
    if (url === `/repos/${REPO}/actions/runs/77`)
      return send(200, { id: 77, status: "completed", conclusion: "success", html_url: `https://github.com/${REPO}/actions/runs/77`, created_at: new Date().toISOString() });
    return send(404, { message: "Not Found" });
  });
});

describe("one-click updates", () => {
  let owner: TestUser;
  let member: TestUser;
  let saved: Record<string, unknown> | null = null;
  beforeAll(async () => {
    await new Promise<void>((ok) => server.listen(4557, "127.0.0.1", () => ok()));
    owner = await user("owner");
    member = await user("member");
    saved = (await admin.from("workspace_settings").select("latest_version,latest_checked_at,latest_security").eq("id", 1).single()).data;
    // Pretend GitHub just reported a newer release, so the check isn't repeated.
    await admin.from("workspace_settings").update({ latest_version: "9.9.9", latest_checked_at: new Date().toISOString(), latest_security: false }).eq("id", 1);
    await admin.from("update_link").update({ token_sealed: null, token_hint: null, repo: null, auto_update: false, run_id: null, run_version: null, run_url: null, run_started_at: null }).eq("id", 1);
  });
  afterAll(async () => {
    await admin.from("update_link").update({ token_sealed: null, token_hint: null, repo: null, auto_update: false, run_id: null, run_version: null, run_url: null, run_started_at: null }).eq("id", 1);
    if (saved) await admin.from("workspace_settings").update(saved).eq("id", 1);
    await new Promise((ok) => server.close(ok));
  });

  it("is for admins only", async () => {
    expect((await member.api.get("/updates/github")).status).toBe(403);
    expect((await member.api.put("/updates/github", { token: GOOD, repo: REPO })).status).toBe(403);
  });

  it("offers a token form filled with only Actions write", async () => {
    const r = await owner.api.get("/updates/github");
    expect(r.status).toBe(200);
    expect(r.body.connected).toBe(false);
    expect(r.body.tokenUrl).toContain("actions=write");
    expect(r.body.tokenUrl).not.toMatch(/contents=|workflows=|secrets=/);
  });

  it("explains a wrong token or repository, and saves nothing", async () => {
    const bad = await owner.api.put("/updates/github", { token: "github_pat_wrong0123456789abcdefABCDEFxyz", repo: REPO });
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).toContain("didn't accept the token");
    const missing = await owner.api.put("/updates/github", { token: GOOD, repo: "acme/other" });
    expect(missing.status).toBe(400);
    expect(JSON.stringify(missing.body)).toContain("can't find acme/other");
    const noWf = await owner.api.put("/updates/github", { token: GOOD, repo: "acme/no-workflow" });
    expect(noWf.status).toBe(400);
    expect(noWf.body.error.message).toContain("workflow yet");
    expect(noWf.body.error.message).toContain(".github/workflows/update-workloop.yml");
    expect((await owner.api.get("/updates/github")).body.connected).toBe(false);
  });

  it("connects, keeps the token encrypted and never shows it again", async () => {
    const r = await owner.api.put("/updates/github", { token: GOOD, repo: REPO });
    expect(r.status).toBe(200);
    expect(r.body.connected).toBe(true);
    expect(r.body.repo).toBe(REPO);
    expect(JSON.stringify(r.body)).not.toContain(GOOD);
    const row = (await admin.from("update_link").select("token_sealed,token_hint").eq("id", 1).single()).data!;
    expect(row.token_sealed).not.toContain(GOOD);
    expect(row.token_hint).toBe(`…${GOOD.slice(-4)}`);
    expect((await owner.api.get("/updates")).body.oneClick).toBe(true);
  });

  it("installs only the newest release, then follows the run", async () => {
    expect((await owner.api.post("/updates/install", { version: "1.2.3" })).status).toBe(400);
    const r = await owner.api.post("/updates/install", { version: "9.9.9" });
    expect(r.status).toBe(200);
    expect(dispatched.at(-1)).toEqual({ version: "9.9.9", upstream: "Mahesh1356/workloop", ref: "main" });
    expect((await owner.api.post("/updates/install", { version: "9.9.9" })).status).toBe(409);
    const s = await owner.api.get("/updates/install");
    expect(s.body.run).toMatchObject({ id: 77, version: "9.9.9", status: "completed", conclusion: "success" });
  });

  it("says plainly when the token can't start workflows", async () => {
    await admin.from("update_link").update({ run_started_at: null }).eq("id", 1);
    expect((await owner.api.put("/updates/github", { token: READONLY, repo: REPO })).status).toBe(200);
    const r = await owner.api.post("/updates/install", { version: "9.9.9" });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toContain("Actions: Read and write");
  });

  it("turns automatic updates on and off, and disconnects", async () => {
    expect((await owner.api.patch("/updates/github", { auto_update: true })).body.autoUpdate).toBe(true);
    const off = await owner.api.del("/updates/github");
    expect(off.body.connected).toBe(false);
    expect(off.body.autoUpdate).toBe(false);
    expect((await owner.api.patch("/updates/github", { auto_update: true })).status).toBe(400);
  });
});

/* A fake GitHub on 127.0.0.1:4557 stands in for api.github.com (see src/lib/server/github-update.ts). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { admin, type TestUser } from "../helpers/users";
import { user } from "./integrations-fixtures";

const GOOD = "github_pat_goodtoken0123456789abcdefABCDEF";
const READONLY = "github_pat_readonly0123456789abcdefABCDEF";
const REPO = "acme/workloop";
const dispatched: { version: string; upstream: string; ref: string }[] = [];
const WORKFLOW_YML = "name: Update Workloop\non: workflow_dispatch\n";
const added: { path: string; branch: string; content: string; auth: string }[] = [];
/** Tokens deleted or expired on GitHub since they were saved. */
const revoked = new Set<string>();
const cancelledRuns: number[] = [];

const server: Server = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const auth = req.headers.authorization ?? "";
    const send = (status: number, body?: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(body === undefined ? "" : JSON.stringify(body));
    };
    const url = req.url ?? "";
    // The official repository's workflow file, read without a token.
    if (url.startsWith("/repos/Mahesh1356/workloop/contents/.github/workflows/update-workloop.yml")) {
      if (auth) return send(400, { message: "the official repository is read without the admin's token" });
      return send(200, { encoding: "base64", content: Buffer.from(WORKFLOW_YML).toString("base64").replace(/(.{20})/g, "$1\n") });
    }
    if ((auth !== `Bearer ${GOOD}` && auth !== `Bearer ${READONLY}`) || revoked.has(auth.slice(7))) return send(401, { message: "Bad credentials" });
    if (!url.startsWith(`/repos/${REPO}`) && !url.startsWith("/repos/acme/no-workflow")) return send(404, { message: "Not Found" });
    if (url === `/repos/${REPO}`) return send(200, { full_name: REPO, default_branch: "main" });
    if (url === `/repos/${REPO}/actions/workflows/update-workloop.yml`) return send(200, { id: 1, path: ".github/workflows/update-workloop.yml" });
    if (url === "/repos/acme/no-workflow") return send(200, { full_name: "acme/no-workflow", default_branch: "trunk" });
    if (url === "/repos/acme/no-workflow/contents/.github/workflows/update-workloop.yml" && req.method === "PUT") {
      // READONLY stands for a token made before Contents and Workflows were asked for.
      if (auth === `Bearer ${READONLY}`) return send(403, { message: "Resource not accessible by personal access token" });
      const b = JSON.parse(raw);
      added.push({ path: ".github/workflows/update-workloop.yml", branch: b.branch, content: Buffer.from(b.content, "base64").toString(), auth });
      return send(201, { content: { path: ".github/workflows/update-workloop.yml" } });
    }
    if (url === `/repos/${REPO}/actions/workflows/update-workloop.yml/dispatches` && req.method === "POST") {
      if (auth === `Bearer ${READONLY}`) return send(403, { message: "Resource not accessible by personal access token" });
      const b = JSON.parse(raw);
      dispatched.push({ ...b.inputs, ref: b.ref });
      return send(200, { workflow_run_id: 77, html_url: `https://github.com/${REPO}/actions/runs/77` });
    }
    // Run 88 is still merging; it can be cancelled.
    if (url === `/repos/${REPO}/actions/runs/88`)
      return send(200, { id: 88, status: "in_progress", conclusion: null, html_url: `https://github.com/${REPO}/actions/runs/88`, created_at: new Date().toISOString() });
    if (url === `/repos/${REPO}/actions/runs/88/cancel` && req.method === "POST") {
      cancelledRuns.push(88);
      return send(202, {});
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

  it("offers a token form filled with Actions, Contents and Workflows write, nothing more", async () => {
    const r = await owner.api.get("/updates/github");
    expect(r.status).toBe(200);
    expect(r.body.connected).toBe(false);
    expect(r.body.tokenUrl).toContain("actions=write");
    expect(r.body.tokenUrl).toContain("contents=write");
    expect(r.body.tokenUrl).toContain("workflows=write");
    expect(r.body.tokenUrl).not.toMatch(/secrets=|administration=/);
  });

  it("explains a wrong token or repository, and saves nothing", async () => {
    const bad = await owner.api.put("/updates/github", { token: "github_pat_wrong0123456789abcdefABCDEFxyz", repo: REPO });
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).toContain("didn't accept the token");
    const missing = await owner.api.put("/updates/github", { token: GOOD, repo: "acme/other" });
    expect(missing.status).toBe(400);
    expect(JSON.stringify(missing.body)).toContain("can't find acme/other");
    // A token that can't add files: the missing workflow is explained, nothing is saved.
    const noWf = await owner.api.put("/updates/github", { token: READONLY, repo: "acme/no-workflow" });
    expect(noWf.status).toBe(400);
    expect(noWf.body.error.message).toContain("workflow yet");
    expect(noWf.body.error.message).toContain('"Contents" and "Workflows"');
    expect(noWf.body.error.message).toContain(".github/workflows/update-workloop.yml");
    expect(added).toHaveLength(0);
    expect((await owner.api.get("/updates/github")).body.connected).toBe(false);
  });

  it("adds the missing Update Workloop workflow with the token, on the default branch", async () => {
    const r = await owner.api.put("/updates/github", { token: GOOD, repo: "acme/no-workflow" });
    expect(r.status).toBe(200);
    expect(r.body.connected).toBe(true);
    expect(r.body.addedWorkflow).toBe(true);
    expect(added).toEqual([{ path: ".github/workflows/update-workloop.yml", branch: "trunk", content: WORKFLOW_YML, auth: `Bearer ${GOOD}` }]);
    await owner.api.del("/updates/github");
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

  it("cancels an update while GitHub is still merging it, but not once it has finished", async () => {
    // Run 77 has finished (merged): too late, the deploy carries on.
    const late = await owner.api.del("/updates/install");
    expect(late.status).toBe(409);
    expect(late.body.error.message).toContain("already finished");
    expect(cancelledRuns).toHaveLength(0);
    // Run 88 is still merging: GitHub cancels it and Workloop forgets it, so Update can start again.
    await admin.from("update_link").update({ run_id: 88, run_version: "9.9.9", run_url: null, run_started_at: new Date(Date.now() - 10 * 60_000).toISOString() }).eq("id", 1);
    // Pressing Update again while it runs doesn't start a second one.
    const again = await owner.api.post("/updates/install", { version: "9.9.9" });
    expect(again.status).toBe(409);
    expect(again.body.error.message).toContain("already running");
    const r = await owner.api.del("/updates/install");
    expect(r.status).toBe(200);
    expect(cancelledRuns).toEqual([88]);
    expect((await owner.api.get("/updates/install")).body.run).toBeNull();
    expect((await owner.api.del("/updates/install")).status).toBe(409);
    expect((await member.api.del("/updates/install")).status).toBe(403);
  });

  it("says plainly when the token can't start workflows", async () => {
    await admin.from("update_link").update({ run_started_at: null }).eq("id", 1);
    expect((await owner.api.put("/updates/github", { token: READONLY, repo: REPO })).status).toBe(200);
    const r = await owner.api.post("/updates/install", { version: "9.9.9" });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toContain("Actions: Read and write");
  });

  it("forgets a saved token GitHub no longer accepts, so Update asks for a new one", async () => {
    await admin.from("update_link").update({ run_started_at: null }).eq("id", 1);
    expect((await owner.api.put("/updates/github", { token: GOOD, repo: REPO })).status).toBe(200);
    revoked.add(GOOD);
    try {
      const r = await owner.api.post("/updates/install", { version: "9.9.9" });
      expect(r.status).toBe(400);
      expect(r.body.error.message).toContain("didn't accept the saved token");
      expect(r.body.error.details).toEqual({ reconnect: true });
      const link = await owner.api.get("/updates/github");
      expect(link.body.connected).toBe(false);
      expect(link.body.repo).toBe(REPO);
      const row = (await admin.from("update_link").select("token_sealed,token_hint").eq("id", 1).single()).data!;
      expect(row).toEqual({ token_sealed: null, token_hint: null });
    } finally {
      revoked.delete(GOOD);
    }
    expect((await owner.api.put("/updates/github", { token: GOOD, repo: REPO })).status).toBe(200);
  });

  it("turns automatic updates on and off, and disconnects", async () => {
    expect((await owner.api.patch("/updates/github", { auto_update: true })).body.autoUpdate).toBe(true);
    const off = await owner.api.del("/updates/github");
    expect(off.body.connected).toBe(false);
    expect(off.body.autoUpdate).toBe(false);
    expect((await owner.api.patch("/updates/github", { auto_update: true })).status).toBe(400);
  });
});

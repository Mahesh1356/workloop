/**
 * Payloads shaped like the official examples:
 * - GitHub: docs.github.com "Validating webhook deliveries" (test vector) and the push,
 *   pull_request and ping schemas GitHub publishes (@octokit/openapi-webhooks).
 * - Bitbucket Cloud: support.atlassian.com "Event payloads" and "Manage webhooks".
 */
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseDelivery, verifySignature } from "@/app/api/v1/integrations/_lib/github-parse";
import { parseBitbucket } from "@/app/api/v1/integrations/_lib/bitbucket-parse";

describe("signatures", () => {
  it("matches GitHub's published test vector", () => {
    expect(verifySignature("It's a Secret to Everybody", "Hello, World!", "sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17")).toBe(true);
    expect(verifySignature("It's a Secret to Everybody", "Hello, World", "sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17")).toBe(false);
  });
  it("checks Bitbucket's X-Hub-Signature (sha256=<HMAC hex of the raw body>)", () => {
    const body = '{"push":{"changes":[]}}';
    const header = "sha256=" + createHmac("sha256", "bb-secret").update(body).digest("hex");
    expect(verifySignature("bb-secret", body, header)).toBe(true);
    expect(verifySignature("bb-secret", body, header.toUpperCase().replace("SHA256=", "sha256="))).toBe(true);
    expect(verifySignature("bb-secret", body.replace("[]", "[ ]"), header)).toBe(false);
  });
});

const ghRepo = {
  id: 1296269, name: "web", full_name: "acme/web", html_url: "https://github.com/acme/web",
  default_branch: "main", master_branch: "main", private: true,
};
const ghCommit = (id: string, message: string) => ({
  id, tree_id: "f".repeat(40), distinct: true, message, timestamp: "2026-12-23T10:00:00+05:30",
  url: `https://github.com/acme/web/commit/${id}`,
  author: { name: "Asha Rao", email: "asha@example.com", username: "asha" },
  committer: { name: "GitHub", email: "noreply@github.com", username: "web-flow" },
  added: [], removed: [], modified: ["src/app.ts"],
});

describe("GitHub payloads (official schema shape)", () => {
  it("push to a feature branch links the branch and commits; fixes wait for the default branch", () => {
    const c1 = ghCommit("1".repeat(40), "WL-4 start search");
    const c2 = ghCommit("2".repeat(40), "Fixes WL-4\n\nAdds the index");
    const p = parseDelivery("push", {
      ref: "refs/heads/wl-4-search", before: "0".repeat(40), after: c2.id, base_ref: null,
      created: false, deleted: false, forced: false, compare: "https://github.com/acme/web/compare/x...y",
      commits: [c1, c2], head_commit: c2, repository: ghRepo,
      pusher: { name: "asha", email: "asha@example.com" }, sender: { login: "asha", id: 1 },
    });
    expect(p.repo).toBe("acme/web");
    expect(p.refs.map((r) => r.kind)).toEqual(["branch", "commit", "commit"]);
    expect(p.refs[0]).toMatchObject({ url: "https://github.com/acme/web/tree/wl-4-search", author: "asha", state: "open" });
    expect(p.refs[2]).toMatchObject({ sha: c2.id, title: "Fixes WL-4", author: "asha", fixes: [] });
    const main = parseDelivery("push", { ref: "refs/heads/main", created: false, deleted: false, commits: [c2], head_commit: c2, repository: ghRepo, sender: { login: "asha" } });
    expect(main.refs[0]!.fixes).toEqual(["WL-4"]);
  });

  it("branch created (no commits) and deleted pushes", () => {
    const created = parseDelivery("push", { ref: "refs/heads/WL-8-x", before: "0".repeat(40), after: "3".repeat(40), created: true, deleted: false, commits: [], head_commit: ghCommit("3".repeat(40), "init"), repository: ghRepo, sender: { login: "asha" } });
    expect(created.refs).toEqual([expect.objectContaining({ kind: "branch", keys: ["WL-8"], state: "open" })]);
    const deleted = parseDelivery("push", { ref: "refs/heads/WL-8-x", after: "0".repeat(40), created: false, deleted: true, commits: [], head_commit: null, repository: ghRepo, sender: { login: "asha" } });
    expect(deleted.refs[0]).toMatchObject({ kind: "branch", state: "closed" });
  });

  it("pull_request actions: opened, closed unmerged, closed merged, reopened", () => {
    const pr = (action: string, state: string, merged: boolean) => parseDelivery("pull_request", {
      action, number: 12, repository: ghRepo, sender: { login: "asha" },
      pull_request: { number: 12, state, merged, title: "WL-4 Search", body: null, html_url: "https://github.com/acme/web/pull/12", user: { login: "asha" }, head: { ref: "wl-4-search" }, base: { ref: "main" } },
    }).refs[0];
    expect(pr("opened", "open", false)).toMatchObject({ state: "open", move_on_merge: false, url: "https://github.com/acme/web/pull/12" });
    expect(pr("closed", "closed", false)).toMatchObject({ state: "closed", move_on_merge: false });
    expect(pr("closed", "closed", true)).toMatchObject({ state: "merged", move_on_merge: true });
    expect(pr("reopened", "open", false)).toMatchObject({ state: "open", move_on_merge: false });
    expect(pr("synchronize", "open", false)).toMatchObject({ state: "open", move_on_merge: false });
  });

  it("ping confirms the connection", () => {
    const p = parseDelivery("ping", { zen: "Keep it logically awesome.", hook_id: 1, hook: { type: "Repository", events: ["push", "pull_request"] }, repository: ghRepo, sender: { login: "asha" } });
    expect(p.refs).toEqual([]);
    expect(p.message).toMatch(/connected/);
  });
});

const account = { type: "user", display_name: "Asha Rao", uuid: "{0000}", account_id: "1111", nickname: "asha" };
const bbRepo = { type: "repository", name: "web", full_name: "acme/web", uuid: "{2222}", is_private: true, links: { html: { href: "https://bitbucket.org/acme/web" } } };
const bbCommit = (hash: string, message: string, author: unknown = { type: "author", raw: "Asha Rao <asha@example.com>", user: account }) => ({
  hash, type: "commit", message, author, links: { html: { href: `https://bitbucket.org/acme/web/commits/${hash}` } },
});

describe("Bitbucket Cloud payloads (official example shape)", () => {
  it("repo:push with new/old, created/forced/closed/truncated", () => {
    const head = "709d658dc5b6d6afcd46049c2f332ee3f515a67d";
    const p = parseBitbucket("repo:push", {
      actor: account, repository: bbRepo,
      push: { changes: [{
        new: { type: "branch", name: "WL-4-search", target: { type: "commit", hash: head, author: account, message: "WL-4 search\n", date: "2026-12-23T04:30:00+00:00" }, links: { html: { href: "https://bitbucket.org/acme/web/branch/WL-4-search" } } },
        old: { type: "branch", name: "WL-4-search", target: { type: "commit", hash: "0".repeat(40) } },
        created: false, forced: false, closed: false, truncated: false,
        commits: [bbCommit(head, "WL-4 search\n"), bbCommit("03f4a7270240708834de475bcf21532d6134777e", "fixes WL-4\n", account)],
        links: { html: { href: "https://bitbucket.org/acme/web/branches/compare/x..y" } },
      }] },
    });
    expect(p.repo).toBe("acme/web");
    expect(p.refs.map((r) => r.kind)).toEqual(["branch", "commit", "commit"]);
    expect(p.refs[0]).toMatchObject({ author: "Asha Rao", url: "https://bitbucket.org/acme/web/branch/WL-4-search" });
    expect(p.refs[1]).toMatchObject({ sha: head, title: "WL-4 search", author: "Asha Rao", url: `https://bitbucket.org/acme/web/commits/${head}` });
    expect(p.refs[2]).toMatchObject({ author: "Asha Rao", fixes: [] }); // feature branch: no auto-move
  });

  it("branch created (old is null) and deleted (new is null, closed true)", () => {
    const created = parseBitbucket("repo:push", { actor: account, repository: bbRepo, push: { changes: [{ new: { type: "branch", name: "WL-8-x", target: { type: "commit", hash: "a".repeat(40) } }, old: null, created: true, closed: false, forced: false, truncated: false, commits: [] }] } });
    expect(created.refs).toEqual([expect.objectContaining({ kind: "branch", keys: ["WL-8"], state: "open" })]);
    const deleted = parseBitbucket("repo:push", { actor: account, repository: bbRepo, push: { changes: [{ new: null, old: { type: "branch", name: "WL-8-x" }, created: false, closed: true, forced: false, truncated: false, commits: [] }] } });
    expect(deleted.refs[0]).toMatchObject({ kind: "branch", state: "closed" });
  });

  it("fixes on main move tickets; the default-branch name isn't in the payload, so main or master count", () => {
    const p = parseBitbucket("repo:push", { actor: account, repository: bbRepo, push: { changes: [{ new: { type: "branch", name: "main" }, old: { type: "branch", name: "main" }, commits: [bbCommit("b".repeat(40), "Fixes WL-4\n")] }] } });
    expect(p.refs[0]!.fixes).toEqual(["WL-4"]);
  });

  it("pull request created, updated, fulfilled (MERGED) and rejected (DECLINED)", () => {
    const pr = (event: string, state: string) => parseBitbucket(event, {
      actor: account, repository: bbRepo,
      pullrequest: {
        id: 1, title: "WL-4 Search", description: "Description of pull request", state, author: account,
        source: { branch: { name: "branch2" }, commit: { hash: "d3c4b2" }, repository: bbRepo },
        destination: { branch: { name: "main" }, commit: { hash: "ce5965" }, repository: bbRepo },
        merge_commit: state === "MERGED" ? { hash: "764413d85e29" } : null,
        participants: [], reviewers: [], close_source_branch: true,
        links: { html: { href: "https://bitbucket.org/acme/web/pull-requests/1" } },
      },
    }).refs[0];
    expect(pr("pullrequest:created", "OPEN")).toMatchObject({ kind: "pr", number: 1, state: "open", author: "Asha Rao", branch: "branch2", move_on_merge: false });
    expect(pr("pullrequest:updated", "OPEN")).toMatchObject({ state: "open", move_on_merge: false });
    expect(pr("pullrequest:fulfilled", "MERGED")).toMatchObject({ state: "merged", move_on_merge: true, url: "https://bitbucket.org/acme/web/pull-requests/1" });
    expect(pr("pullrequest:rejected", "DECLINED")).toMatchObject({ state: "closed", move_on_merge: false });
  });
});

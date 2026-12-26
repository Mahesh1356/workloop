import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { findFixes, findKeys, parseDelivery, verifySignature } from "@/app/api/v1/integrations/_lib/github-parse";
import { branchName } from "@/components/integrations/branch-name";

describe("github parsing", () => {
  it("verifies signatures in constant time and rejects malformed headers", () => {
    const body = '{"a":1}';
    const good = "sha256=" + createHmac("sha256", "s3cret").update(body).digest("hex");
    expect(verifySignature("s3cret", body, good)).toBe(true);
    expect(verifySignature("other", body, good)).toBe(false);
    expect(verifySignature("s3cret", body + " ", good)).toBe(false);
    expect(verifySignature("s3cret", body, null)).toBe(false);
    expect(verifySignature("s3cret", body, "sha1=abc")).toBe(false);
    expect(verifySignature("s3cret", body, "sha256=zz")).toBe(false);
  });

  it("finds keys in messages and branch names", () => {
    expect(findKeys("WL-12 fix login", "wl-12-fix-login", "feature/ab-7")).toEqual(["WL-12", "AB-7"]);
    expect(findKeys("version 1-2 and x-1")).toEqual([]);
    expect(findKeys("WL-007")).toEqual(["WL-7"]);
    expect(findFixes("Tidy up. Fixes WL-12, closes: wl-3; resolved #AB-9; fixing WL-1")).toEqual(["WL-12", "WL-3", "AB-9"]);
  });

  it("suggests short branch names", () => {
    expect(branchName("WL-12", "Fix the login form on Safari (iOS 17)!")).toBe("wl-12-fix-the-login-form-on-safari");
    expect(branchName("WL-3", "  ")).toBe("wl-3");
    expect(branchName("WL-4", "Crème brûlée")).toBe("wl-4-creme-brulee");
  });

  it("parses pushes (commits + branch, fixes only on the default branch) and PRs", () => {
    const repository = { full_name: "a/b", html_url: "https://github.com/a/b", default_branch: "main" };
    const push = parseDelivery("push", {
      ref: "refs/heads/wl-5-x", repository,
      commits: [{ id: "a".repeat(40), message: "WL-9 fixes WL-9\nbody", url: "https://github.com/a/b/commit/aaa", author: { username: "o" } }],
    });
    expect(push.refs.map((r) => r.kind)).toEqual(["branch", "commit"]);
    expect(push.refs[1]).toMatchObject({ keys: ["WL-9", "WL-5"], fixes: [], title: "WL-9 fixes WL-9" });
    const main = parseDelivery("push", { ref: "refs/heads/main", repository, commits: [{ id: "b".repeat(40), message: "fixes WL-9" }] });
    expect(main.refs[0]!.fixes).toEqual(["WL-9"]);
    expect(parseDelivery("push", { ref: "refs/tags/v1", repository }).refs).toEqual([]);
    const pr = parseDelivery("pull_request", {
      action: "closed", repository,
      pull_request: { number: 3, title: "Login", body: "Closes WL-2", merged: true, state: "closed", html_url: "javascript:alert(1)", head: { ref: "x" }, user: { login: "u" } },
    });
    expect(pr.refs[0]).toMatchObject({ kind: "pr", ref_key: "3", state: "merged", move_on_merge: true, keys: ["WL-2"], url: undefined });
    // A merged PR without keys is still sent, so tickets named in its commits close;
    // an open one without keys isn't.
    const noKeys = (action: string, merged: boolean) => parseDelivery("pull_request", {
      action, repository,
      pull_request: { number: 4, title: "Tidy up", body: "", merged, state: merged ? "closed" : "open", head: { ref: "tidy" }, user: { login: "u" } },
    });
    expect(noKeys("closed", true).refs[0]).toMatchObject({ kind: "pr", keys: [], branch: "tidy", move_on_merge: true });
    expect(noKeys("opened", false).refs).toEqual([]);
    expect(noKeys("closed", false).refs).toEqual([]);
    expect(parseDelivery("issues", {}).refs).toEqual([]);
  });
});

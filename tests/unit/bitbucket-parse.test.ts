import { describe, expect, it } from "vitest";
import { parseBitbucket } from "@/app/api/v1/integrations/_lib/bitbucket-parse";

const repository = { full_name: "acme/web", links: { html: { href: "https://bitbucket.org/acme/web" } }, mainbranch: { name: "main" } };

describe("Bitbucket payloads", () => {
  it("links branches and commits from a push, with fixes only on the main branch", () => {
    const sha = "a".repeat(40);
    const p = parseBitbucket("repo:push", {
      repository,
      actor: { display_name: "Asha" },
      push: { changes: [{ new: { type: "branch", name: "main" }, commits: [{ hash: sha, message: "Fixes WL-3 login\n\nmore", links: { html: { href: `https://bitbucket.org/acme/web/commits/${sha}` } }, author: { raw: "Asha <a@x.io>", user: { display_name: "Asha" } } }] }] },
    });
    expect(p.repo).toBe("acme/web");
    expect(p.refs).toHaveLength(1);
    expect(p.refs[0]).toMatchObject({ kind: "commit", sha, title: "Fixes WL-3 login", author: "Asha", keys: ["WL-3"], fixes: ["WL-3"] });

    const feature = parseBitbucket("repo:push", { repository, push: { changes: [{ new: { type: "branch", name: "wl-7-search" }, commits: [{ hash: "b".repeat(40), message: "fixes WL-7" }] }] } });
    expect(feature.refs.map((r) => r.kind)).toEqual(["branch", "commit"]);
    expect(feature.refs[1]!.fixes).toEqual([]);
    expect(feature.refs[0]!.url).toBe("https://bitbucket.org/acme/web/branch/wl-7-search");
  });

  it("marks a deleted branch closed and ignores tags", () => {
    const del = parseBitbucket("repo:push", { repository, push: { changes: [{ new: null, old: { type: "branch", name: "WL-9-x" }, closed: true }] } });
    expect(del.refs[0]).toMatchObject({ kind: "branch", state: "closed" });
    expect(parseBitbucket("repo:push", { repository, push: { changes: [{ new: { type: "tag", name: "WL-1" } }] } }).refs).toEqual([]);
  });

  it("maps pull request events, moving tickets only when merged", () => {
    const pr = (event: string, state: string) =>
      parseBitbucket(event, { repository, pullrequest: { id: 41, title: "WL-12 Faster search", state, description: "", links: { html: { href: "https://bitbucket.org/acme/web/pull-requests/41" } }, author: { display_name: "Asha" }, source: { branch: { name: "feature/x" } } } });
    expect(pr("pullrequest:created", "OPEN").refs[0]).toMatchObject({ kind: "pr", number: 41, state: "open", move_on_merge: false, keys: ["WL-12"] });
    expect(pr("pullrequest:fulfilled", "MERGED").refs[0]).toMatchObject({ state: "merged", move_on_merge: true });
    expect(pr("pullrequest:rejected", "DECLINED").refs[0]).toMatchObject({ state: "closed", move_on_merge: false });
    expect(pr("pullrequest:comment_created", "OPEN").refs).toEqual([]);
    const noKeys = (event: string, state: string) =>
      parseBitbucket(event, { repository, pullrequest: { id: 42, title: "Tidy up", state, description: "", author: { display_name: "Asha" }, source: { branch: { name: "tidy" } } } });
    expect(noKeys("pullrequest:fulfilled", "MERGED").refs[0]).toMatchObject({ kind: "pr", keys: [], branch: "tidy", move_on_merge: true });
    expect(noKeys("pullrequest:created", "OPEN").refs).toEqual([]);
  });
});

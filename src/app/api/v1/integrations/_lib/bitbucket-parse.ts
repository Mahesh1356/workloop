/**
 * Pure helpers for Bitbucket Cloud webhook payloads. They turn a delivery into
 * the same refs GitHub deliveries make, so linking, moving tickets and history
 * work the same way. No I/O here, so they are unit tested in tests/unit.
 *
 * Bitbucket Cloud signs deliveries with the webhook's secret in X-Hub-Signature
 * ("sha256=<hex>", HMAC SHA-256 of the raw body), so verifySignature from
 * github-parse checks it too. Bitbucket Data Center uses other events and is not supported.
 */
import { findFixes, findKeys, type GitRefInput, type ParsedDelivery } from "./github-parse";

/** Bitbucket sends at most the 5 newest commits per branch change ("truncated" marks more). */
const MAX_COMMITS = 50;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
const https = (v: unknown): string | undefined => {
  const s = str(v);
  return s && /^https:\/\/[^\s]+$/.test(s) && s.length <= 2000 ? s : undefined;
};
const html = (o: unknown) => https(obj(obj(obj(o).links).html).href);
const firstLine = (s: string | undefined) => (s ? s.split("\n", 1)[0]!.trim().slice(0, 300) : undefined);
const person = (a: unknown) => {
  const o = obj(a);
  return str(o.display_name) ?? str(o.nickname) ?? str(obj(o.user).display_name) ?? str(obj(o.user).nickname) ?? str(o.raw)?.replace(/\s*<[^>]*>\s*$/, "");
};

/** X-Event-Key values Workloop uses. */
export const BITBUCKET_EVENTS = ["repo:push", "pullrequest:created", "pullrequest:updated", "pullrequest:fulfilled", "pullrequest:rejected"];

export function parseBitbucket(eventKey: string, payload: unknown): ParsedDelivery {
  const p = obj(payload);
  const repoObj = obj(p.repository);
  const repo = str(repoObj.full_name) ?? null;
  const mainBranch = str(obj(repoObj.mainbranch).name);
  const [event, action = null] = eventKey.split(":").length === 2 ? [eventKey.split(":")[0]!, eventKey.split(":")[1]!] : [eventKey, null];

  if (eventKey === "repo:push") {
    const changes = Array.isArray(obj(p.push).changes) ? (obj(p.push).changes as unknown[]) : [];
    const refs: GitRefInput[] = [];
    const repoUrl = html(repoObj);
    for (const rawChange of changes) {
      const ch = obj(rawChange);
      const next = obj(ch.new);
      const old = obj(ch.old);
      const deleted = !ch.new || ch.closed === true;
      const kind = str(next.type) ?? str(old.type);
      if (kind !== "branch") continue; // tags aren't linked
      const branch = (str(next.name) ?? str(old.name) ?? "").slice(0, 255);
      if (!branch) continue;
      const isMain = mainBranch ? branch === mainBranch : branch === "main" || branch === "master";
      const branchKeys = findKeys(branch);
      if (branchKeys.length) {
        refs.push({
          kind: "branch",
          ref_key: branch,
          title: branch.slice(0, 300),
          branch,
          url: repoUrl ? `${repoUrl}/branch/${branch.split("/").map(encodeURIComponent).join("/")}` : undefined,
          state: deleted ? "closed" : "open",
          author: person(p.actor),
          keys: branchKeys,
        });
      }
      if (deleted) continue;
      const commits = Array.isArray(ch.commits) ? (ch.commits as unknown[]).slice(0, MAX_COMMITS) : [];
      for (const rawCommit of commits) {
        const c = obj(rawCommit);
        const sha = str(c.hash)?.toLowerCase();
        if (!sha || !/^[0-9a-f]{7,64}$/.test(sha)) continue;
        const message = str(c.message);
        const keys = findKeys(message, branch);
        if (!keys.length) continue;
        refs.push({
          kind: "commit",
          ref_key: sha,
          sha,
          title: firstLine(message),
          url: html(c),
          author: person(c.author),
          branch,
          keys,
          fixes: isMain ? findFixes(message) : [],
        });
      }
    }
    return { event, action, repo, refs };
  }

  if (eventKey.startsWith("pullrequest:")) {
    if (!BITBUCKET_EVENTS.includes(eventKey)) return { event, action, repo, refs: [], message: `The "${eventKey.slice(0, 40)}" event isn't used` };
    const pr = obj(p.pullrequest);
    const number = typeof pr.id === "number" ? pr.id : Number(pr.id);
    if (!Number.isInteger(number) || number <= 0) return { event, action, repo, refs: [], message: "Pull request without a number" };
    const title = str(pr.title);
    const head = str(obj(obj(pr.source).branch).name);
    const keys = findKeys(title, head, str(pr.description));
    const st = str(pr.state);
    const merged = eventKey === "pullrequest:fulfilled" || st === "MERGED";
    const state = merged ? "merged" : eventKey === "pullrequest:rejected" || st === "DECLINED" || st === "SUPERSEDED" ? "closed" : "open";
    const moveOnMerge = eventKey === "pullrequest:fulfilled";
    return {
      event,
      action,
      repo,
      // A merged PR is sent even without keys: the database also closes tickets named in
      // the commits pushed to its branch.
      refs: keys.length || (moveOnMerge && head)
        ? [{
            kind: "pr",
            ref_key: String(number),
            number,
            title: title?.slice(0, 300),
            url: html(pr),
            state,
            author: person(pr.author),
            branch: head?.slice(0, 255),
            keys,
            move_on_merge: moveOnMerge,
          }]
        : [],
    };
  }

  return { event, action, repo, refs: [], message: `The "${eventKey.slice(0, 40)}" event isn't used; send pushes and pull request events` };
}

/**
 * Pure helpers for GitHub webhook payloads: signature check and ticket-key
 * extraction. No I/O here, so they are unit tested in tests/unit.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export type GitRefKind = "commit" | "pr" | "branch";
export type GitRefInput = {
  kind: GitRefKind;
  ref_key: string;
  number?: number;
  sha?: string;
  title?: string;
  url?: string;
  state?: "open" | "closed" | "merged";
  author?: string;
  branch?: string;
  keys: string[];
  fixes?: string[];
  move_on_merge?: boolean;
};
export type ParsedDelivery = { event: string; action: string | null; repo: string | null; refs: GitRefInput[]; message?: string };

/** GitHub sends up to 2048 commits per push; the newest 200 are linked. */
const MAX_COMMITS = 200;
const MAX_TEXT = 20_000;

/** Verify GitHub's X-Hub-Signature-256 header ("sha256=<hex>") in constant time. */
export function verifySignature(secret: string, rawBody: string | Buffer, header: string | null): boolean {
  if (!header || !header.startsWith("sha256=")) return false;
  const given = header.slice(7).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(given)) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const got = Buffer.from(given, "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** Every key-like token ("WL-12", "wl-12-fix-login") in upper case, without duplicates. */
export function findKeys(...texts: (string | null | undefined)[]): string[] {
  const out = new Set<string>();
  for (const t of texts) {
    if (!t) continue;
    const s = t.slice(0, MAX_TEXT);
    for (const m of s.matchAll(/(?<![A-Za-z0-9])([A-Za-z][A-Za-z0-9]{1,5})-(\d{1,9})(?![0-9])/g)) {
      out.add(`${m[1]!.toUpperCase()}-${Number(m[2])}`);
      if (out.size >= 20) return [...out];
    }
  }
  return [...out];
}

/** Keys after a closing word: "fixes WL-12", "Closes: wl-3", "resolved WL-9". */
export function findFixes(text: string | null | undefined): string[] {
  if (!text) return [];
  const out = new Set<string>();
  for (const m of text.slice(0, MAX_TEXT).matchAll(/\b(?:fix(?:e[sd])?|close[sd]?|resolve[sd]?)\b\s*:?\s+#?([A-Za-z][A-Za-z0-9]{1,5}-\d{1,9})(?![0-9])/gi)) {
    const [k, n] = m[1]!.split("-");
    out.add(`${k!.toUpperCase()}-${Number(n)}`);
  }
  return [...out];
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
const https = (v: unknown): string | undefined => {
  const s = str(v);
  return s && /^https:\/\/[^\s]+$/.test(s) && s.length <= 2000 ? s : undefined;
};
const firstLine = (s: string | undefined) => (s ? s.split("\n", 1)[0]!.trim().slice(0, 300) : undefined);

/** Turn a webhook payload into refs for github_ingest. Unknown events give no refs. */
export function parseDelivery(event: string, payload: unknown): ParsedDelivery {
  const p = obj(payload);
  const repoObj = obj(p.repository);
  const repo = str(repoObj.full_name) ?? null;
  const action = str(p.action) ?? null;

  if (event === "ping") return { event, action, repo, refs: [], message: "Ping received: the webhook is connected" };

  if (event === "push") {
    const ref = str(p.ref) ?? "";
    if (!ref.startsWith("refs/heads/")) return { event, action, repo, refs: [], message: "Tag pushes are not linked" };
    const branch = ref.slice("refs/heads/".length);
    const isDefault = branch === str(repoObj.default_branch);
    const htmlUrl = https(repoObj.html_url);
    const branchKeys = findKeys(branch);
    const refs: GitRefInput[] = [];
    if (branchKeys.length) {
      refs.push({
        kind: "branch",
        ref_key: branch.slice(0, 255),
        title: branch.slice(0, 300),
        branch: branch.slice(0, 255),
        url: htmlUrl ? `${htmlUrl}/tree/${branch.split("/").map(encodeURIComponent).join("/")}` : undefined,
        state: p.deleted === true ? "closed" : "open",
        author: str(obj(p.sender).login),
        keys: branchKeys,
      });
    }
    if (p.deleted !== true) {
      const commits = Array.isArray(p.commits) ? p.commits.slice(-MAX_COMMITS) : [];
      for (const raw of commits) {
        const c = obj(raw);
        const sha = str(c.id)?.toLowerCase();
        if (!sha || !/^[0-9a-f]{7,64}$/.test(sha)) continue;
        const message = str(c.message);
        const keys = findKeys(message, branch);
        if (!keys.length) continue;
        const author = obj(c.author);
        refs.push({
          kind: "commit",
          ref_key: sha,
          sha,
          title: firstLine(message),
          url: https(c.url),
          author: str(author.username) ?? str(author.name),
          branch: branch.slice(0, 255),
          keys,
          fixes: isDefault ? findFixes(message) : [],
        });
      }
    }
    return { event, action, repo, refs };
  }

  if (event === "pull_request") {
    const pr = obj(p.pull_request);
    const number = typeof pr.number === "number" ? pr.number : Number(p.number);
    if (!Number.isInteger(number) || number <= 0) return { event, action, repo, refs: [], message: "Pull request without a number" };
    const merged = pr.merged === true;
    const head = str(obj(pr.head).ref);
    const title = str(pr.title);
    const keys = findKeys(title, head, str(pr.body));
    const state = merged ? "merged" : str(pr.state) === "closed" ? "closed" : "open";
    const moveOnMerge = action === "closed" && merged;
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
            url: https(pr.html_url),
            state,
            author: str(obj(pr.user).login),
            branch: head?.slice(0, 255),
            keys,
            move_on_merge: moveOnMerge,
          }]
        : [],
    };
  }

  return { event, action, repo, refs: [], message: `The "${event.slice(0, 40)}" event isn't used; send pushes and pull requests` };
}

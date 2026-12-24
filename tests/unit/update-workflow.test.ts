/**
 * Runs the "Update" step of .github/workflows/update-workloop.yml against throwaway git repos:
 * an "official" repo with releases, and copies made the way Vercel's deploy button makes them
 * (one fresh commit, history not linked to Workloop's).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
/** The "Update" step's `run: |` block, with its YAML indentation removed. */
function updateScript(): string {
  const lines = readFileSync(path.join(process.cwd(), ".github/workflows/update-workloop.yml"), "utf8").split("\n");
  const step = lines.findIndex((l) => /^\s*- name: Update\s*$/.test(l));
  const run = lines.findIndex((l, i) => i > step && /^\s*run: \|\s*$/.test(l));
  const indent = lines[run + 1]!.match(/^\s*/)![0].length;
  const out: string[] = [];
  for (const l of lines.slice(run + 1)) {
    if (l.trim() !== "" && l.match(/^\s*/)![0].length < indent) break;
    out.push(l.slice(indent));
  }
  return out.join("\n");
}
const script = updateScript();

let root: string;
/** What main looked like before the first release (a copy made from it has no matching tag). */
const OLD = {
  "package.json": JSON.stringify({ name: "workloop", version: "0.1.0" }),
  "src/a.ts": "export const a = 0;\nexport const keep = 'x';\n",
  "src/b.ts": "export const b = 1;\n",
  ".github/workflows/ci.yml": "name: CI v0\n",
  ".github/workflows/update-workloop.yml": "name: Update v0\n",
};
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } }).trim();
const write = (dir: string, files: Record<string, string>) => {
  for (const [f, c] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    writeFileSync(path.join(dir, f), c);
  }
};

function commitAll(dir: string, msg: string) {
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", msg);
}

/** The official repo: an untagged 0.1.0 on main, then 0.2.0, then 0.2.1 (changes app code and ci.yml, adds a file). */
function makeUpstream() {
  const up = path.join(root, "upstream");
  mkdirSync(up);
  git(up, "init", "-q", "-b", "main");
  write(up, OLD);
  commitAll(up, "0.1.0, never tagged");
  write(up, {
    "package.json": JSON.stringify({ name: "workloop", version: "0.2.0" }),
    "src/a.ts": "export const a = 1;\nexport const keep = 'x';\n",
    "src/b.ts": "export const b = 1;\n",
    ".github/workflows/ci.yml": "name: CI v1\n",
    ".github/workflows/update-workloop.yml": "name: Update v1\n",
  });
  commitAll(up, "0.2.0");
  git(up, "tag", "v0.2.0");
  write(up, {
    "package.json": JSON.stringify({ name: "workloop", version: "0.2.1" }),
    "src/a.ts": "export const a = 2;\nexport const keep = 'x';\n",
    "src/new.ts": "export const n = 1;\n",
    ".github/workflows/ci.yml": "name: CI v2\n",
    ".github/workflows/update-workloop.yml": "name: Update v2\n",
  });
  commitAll(up, "0.2.1");
  git(up, "tag", "v0.2.1");
  return up;
}

/** A copy like Vercel makes: the 0.2.0 files in one fresh commit, pushed to its own bare origin. */
function makeCopy(name: string, change?: (dir: string) => void, opts: { dropCi?: boolean; version?: string; files?: Record<string, string> } = {}) {
  const origin = path.join(root, `${name}.git`);
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  const dir = path.join(root, name);
  mkdirSync(dir);
  git(dir, "init", "-q", "-b", "main");
  write(dir, opts.files ?? {
    "package.json": JSON.stringify({ name: "workloop", version: opts.version ?? "0.2.0" }),
    "src/a.ts": "export const a = 1;\nexport const keep = 'x';\n",
    "src/b.ts": "export const b = 1;\n",
    ".github/workflows/update-workloop.yml": "name: Update v1\n",
    ...(opts.dropCi ? {} : { ".github/workflows/ci.yml": "name: CI v1\n" }),
  });
  commitAll(dir, "Initial commit");
  if (change) {
    change(dir);
    commitAll(dir, "My change");
  }
  git(dir, "remote", "add", "origin", origin);
  git(dir, "push", "-q", "origin", "main");
  return { dir, origin };
}

function runUpdate(dir: string, up: string, hasToken = false, version = "0.2.1") {
  const summary = path.join(dir, "..", `${path.basename(dir)}-summary.md`);
  const bin = path.join(root, "bin");
  const r = spawnSync("bash", ["-c", script], {
    cwd: dir,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      VERSION: version,
      UPSTREAM: "Mahesh1356/workloop",
      UPSTREAM_URL: up,
      HAS_TOKEN: hasToken ? "true" : "false",
      GITHUB_STEP_SUMMARY: summary,
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@t",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@t",
    },
  });
  return { ...r, summary: existsSync(summary) ? readFileSync(summary, "utf8") : "" };
}

const show = (origin: string, ref: string, file: string) => {
  try {
    return git(origin, "show", `${ref}:${file}`);
  } catch {
    return null;
  }
};

describe("Update Workloop workflow", () => {
  let up: string;
  beforeAll(() => {
    root = mkdtempSync(path.join(tmpdir(), "wl-update-"));
    up = makeUpstream();
    // A stand-in for the GitHub CLI: records the pull request it was asked to open.
    mkdirSync(path.join(root, "bin"));
    writeFileSync(path.join(root, "bin", "gh"), `#!/bin/sh\necho "$@" > "${root}/gh-called"\n`);
    chmodSync(path.join(root, "bin", "gh"), 0o755);
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("updates a copy with no changes of its own, as one commit, without Workloop's history or CI", () => {
    const { dir, origin } = makeCopy("plain", undefined, { dropCi: true });
    const r = runUpdate(dir, up);
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(show(origin, "main", "src/a.ts")).toContain("a = 2");
    expect(show(origin, "main", "src/new.ts")).toContain("n = 1");
    expect(show(origin, "main", "package.json")).toContain("0.2.1");
    // The copy's workflow files stay as they were, and CI isn't added.
    expect(show(origin, "main", ".github/workflows/update-workloop.yml")).toBe("name: Update v1");
    expect(show(origin, "main", ".github/workflows/ci.yml")).toBeNull();
    // One new commit on top of the copy's own; nothing from Workloop's history.
    expect(git(origin, "rev-list", "--count", "main")).toBe("2");
    expect(r.summary).toContain("Updated to v0.2.1");
    expect(r.summary).toContain(".github/workflows/update-workloop.yml");
  });

  it("keeps the copy's own changes when they don't clash", () => {
    const { origin, dir } = makeCopy("changed", (d) => write(d, { "src/b.ts": "export const b = 42; // mine\n" }));
    const r = runUpdate(dir, up);
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(show(origin, "main", "src/b.ts")).toContain("b = 42");
    expect(show(origin, "main", "src/a.ts")).toContain("a = 2");
  });

  it("works out the starting point from the files when package.json has no matching tag, even without workflow files", () => {
    // Like Vercel's copy of main before the first release: same files, but no .github/workflows.
    const files = Object.fromEntries(Object.entries(OLD).filter(([f]) => !f.startsWith(".github/")));
    const { origin, dir } = makeCopy("untagged", (d) => write(d, { ".github/workflows/update-workloop.yml": "name: Update v1\n" }), { files });
    const r = runUpdate(dir, up);
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(show(origin, "main", "src/a.ts")).toContain("a = 2");
    expect(show(origin, "main", "package.json")).toContain("0.2.1");
    expect(show(origin, "main", ".github/workflows/ci.yml")).toBeNull();
  });

  it("opens a pull request instead of touching main when the copy's changes clash", () => {
    const { origin, dir } = makeCopy("clash", (d) => write(d, { "src/a.ts": "export const a = 99;\nexport const keep = 'x';\n" }));
    const before = git(origin, "rev-parse", "main");
    const r = runUpdate(dir, up);
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(git(origin, "rev-parse", "main")).toBe(before);
    expect(show(origin, "update-workloop-v0.2.1", "src/a.ts")).toContain("<<<<<<<");
    expect(readFileSync(path.join(root, "gh-called"), "utf8")).toContain("pr create");
    expect(r.summary).toContain("src/a.ts");
  });

  it("with WORKLOOP_UPDATE_TOKEN, also updates the workflow files the copy has", () => {
    const { origin, dir } = makeCopy("token", undefined, { dropCi: true });
    const r = runUpdate(dir, up, true);
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(show(origin, "main", ".github/workflows/update-workloop.yml")).toBe("name: Update v2");
    expect(show(origin, "main", ".github/workflows/ci.yml")).toBeNull();
  });

  it("does nothing when the copy is already on that version", () => {
    const { origin, dir } = makeCopy("current", undefined, { version: "0.2.1" });
    const before = git(origin, "rev-parse", "main");
    const r = runUpdate(dir, up);
    expect(r.status).toBe(0);
    expect(git(origin, "rev-parse", "main")).toBe(before);
    expect(r.summary).toContain("Already on v0.2.1");
  });
  it("uses the commit a copy was deployed from when main had moved on since the last release", () => {
    // Workloop's main after 0.2.1, before 0.3.0: package.json still says 0.2.1, but src/a.ts
    // already changed. Vercel copies this. 0.3.0 then changes the same line again.
    const up2 = path.join(root, "upstream2");
    git(root, "clone", "-q", up, up2);
    write(up2, { "src/a.ts": "export const a = 3;\nexport const keep = 'x';\n", "CHANGELOG.md": "- unreleased: a = 3\n" });
    commitAll(up2, "after 0.2.1, not released yet");
    const between = Object.fromEntries(
      git(up2, "ls-files").split("\n").filter((f) => !f.startsWith(".github/")).map((f) => [f, readFileSync(path.join(up2, f), "utf8")]),
    );
    write(up2, {
      "package.json": JSON.stringify({ name: "workloop", version: "0.3.0" }),
      "src/a.ts": "export const a = 4;\nexport const keep = 'x';\n",
      "CHANGELOG.md": "## 0.3.0\n- a = 3\n- a = 4\n",
    });
    commitAll(up2, "0.3.0");
    git(up2, "tag", "v0.3.0");
    const { origin, dir } = makeCopy("between", (d) => write(d, { "src/b.ts": "export const b = 7; // mine\n" }), { files: between });
    const r = runUpdate(dir, up2, false, "0.3.0");
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(r.stdout).toContain("deployed from");
    expect(r.summary).toContain("Updated to v0.3.0");
    expect(show(origin, "main", "src/a.ts")).toContain("a = 4");
    expect(show(origin, "main", "CHANGELOG.md")).toContain("- a = 4");
    expect(show(origin, "main", "src/b.ts")).toContain("b = 7");
    expect(show(origin, "main", "package.json")).toContain("0.3.0");
  });

  it("uses the installed release as the starting point for a copy that was updated before", () => {
    // Deployed at 0.2.0, updated to 0.2.1 (by the action or by hand), now updating to 0.2.2,
    // which changes the same line again: comparing with the deploy-day files would clash.
    const up3 = path.join(root, "upstream3");
    git(root, "clone", "-q", up, up3);
    write(up3, { "package.json": JSON.stringify({ name: "workloop", version: "0.2.2" }), "src/a.ts": "export const a = 5;\nexport const keep = 'x';\n" });
    commitAll(up3, "0.2.2");
    git(up3, "tag", "v0.2.2");
    const { origin, dir } = makeCopy("updated", (d) =>
      write(d, { "package.json": JSON.stringify({ name: "workloop", version: "0.2.1" }), "src/a.ts": "export const a = 2;\nexport const keep = 'x';\n", "src/new.ts": "export const n = 1;\n" }),
    );
    const r = runUpdate(dir, up3, false, "0.2.2");
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(r.stdout).toContain("earlier update");
    expect(show(origin, "main", "src/a.ts")).toContain("a = 5");
    expect(show(origin, "main", "package.json")).toContain("0.2.2");
  });
});

import "server-only";
import { seal, unseal } from "@/lib/server/seal";
import { createServiceClient } from "@/lib/server/supabase";
import { testHooksOn } from "@/lib/server/env";
import pkg from "../../../package.json";

/** The workflow that ships with Workloop and merges a release into the admin's own copy. */
export const WORKFLOW = "update-workloop.yml";
// owner/name; the owner starts with a letter or digit, and neither part is "." or "..".
const REPO_RE = /^[A-Za-z0-9][A-Za-z0-9-]*\/(?!\.\.?$)[A-Za-z0-9_.-]+$/;

export class UpdateError extends Error {
  constructor(message: string, readonly status = 400, readonly details?: { reconnect: true }) {
    super(message);
  }
}

/**
 * The saved token stopped working (expired or deleted on GitHub): forget it, so Workloop shows
 * "not connected" and Update asks for a new token instead of failing the same way every time.
 */
async function tokenRefused(): Promise<UpdateError> {
  await save({ token_sealed: null, token_hint: null });
  return new UpdateError("GitHub didn't accept the saved token. It may have expired or been deleted on GitHub. Paste a new token to carry on.", 400, { reconnect: true });
}

function api(): string {
  if (testHooksOn()) {
    // Tests: a fake GitHub. CI sets the other fakes' variables only, so this one follows them
    // (keeping .github/workflows unchanged between releases, see docs/releasing.md).
    const t = process.env.WORKLOOP_TEST_GITHUB_API ?? (process.env.WORKLOOP_TEST_SLACK_API ? "http://127.0.0.1:4557" : undefined);
    if (t) return t.replace(/\/+$/, "");
  }
  return "https://api.github.com";
}

/** The admin's own copy of Workloop on GitHub: WORKLOOP_DEPLOY_REPO, else what Vercel reports it deployed from. */
export function detectRepo(): string | null {
  const set = process.env.WORKLOOP_DEPLOY_REPO?.trim();
  if (set && REPO_RE.test(set)) return set;
  const owner = process.env.VERCEL_GIT_REPO_OWNER?.trim();
  const slug = process.env.VERCEL_GIT_REPO_SLUG?.trim();
  if ((process.env.VERCEL_GIT_PROVIDER ?? "github") === "github" && owner && slug && REPO_RE.test(`${owner}/${slug}`)) return `${owner}/${slug}`;
  return null;
}

function upstreamRepo(): string {
  const r = process.env.WORKLOOP_RELEASES_REPO?.trim();
  return r && REPO_RE.test(r) ? r : "Mahesh1356/workloop";
}

export function isRepo(v: string) {
  return REPO_RE.test(v);
}

async function gh<T = unknown>(token: string | null, path: string, init: { method?: string; body?: unknown } = {}): Promise<{ status: number; body: T | null }> {
  let res: Response;
  try {
    res = await fetch(`${api()}${path}`, {
      method: init.method ?? "GET",
      headers: {
        Accept: "application/vnd.github+json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        "User-Agent": "workloop-update",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch {
    throw new UpdateError("GitHub didn't answer. Try again in a moment.", 502);
  }
  const text = await res.text().catch(() => "");
  let body: T | null = null;
  try {
    body = text ? (JSON.parse(text) as T) : null;
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

function explain(status: number, what: string, repo: string): UpdateError {
  if (status === 401) return new UpdateError("GitHub didn't accept the token. It may have expired or been deleted. Connect GitHub again with a new token.", 400);
  if (status === 403)
    return new UpdateError(`The token can't ${what} in ${repo}. Give it "Actions: Read and write" on that repository, and check that Actions are turned on there.`, 400);
  if (status === 404) return new UpdateError(`GitHub can't find ${repo} or its "Update Workloop" workflow with this token. Check the repository name and that the token includes it.`, 400);
  if (status === 422) return new UpdateError(`GitHub refused to start the workflow in ${repo}. Check that Actions are turned on and the workflow file is on the default branch.`, 400);
  return new UpdateError(`GitHub answered ${status} when trying to ${what}.`, 502);
}

export type Link = {
  repo: string | null;
  tokenHint: string | null;
  connected: boolean;
  autoUpdate: boolean;
  connectedAt: string | null;
  run: RunInfo | null;
  /** Set by connect when Workloop added the missing "Update Workloop" workflow file. */
  addedWorkflow?: boolean;
};
export type RunInfo = { id: number | null; version: string | null; url: string | null; startedAt: string | null; status: string | null; conclusion: string | null };

type Row = {
  repo: string | null;
  token_sealed: string | null;
  token_hint: string | null;
  auto_update: boolean;
  connected_at: string | null;
  run_id: number | null;
  run_version: string | null;
  run_url: string | null;
  run_started_at: string | null;
};

async function row(): Promise<Row> {
  const { data, error } = await createServiceClient().from("update_link").select("*").eq("id", 1).maybeSingle();
  if (error) throw error;
  return (data as Row | null) ?? { repo: null, token_sealed: null, token_hint: null, auto_update: false, connected_at: null, run_id: null, run_version: null, run_url: null, run_started_at: null };
}

async function save(patch: Partial<Row> & Record<string, unknown>) {
  const { error } = await createServiceClient().from("update_link").upsert({ id: 1, ...patch, updated_at: new Date().toISOString() });
  if (error) throw error;
}

function token(r: Row): string | null {
  if (!r.token_sealed) return null;
  try {
    return unseal(r.token_sealed);
  } catch {
    return null; // WORKLOOP_SECRET changed: treat as not connected
  }
}

/** Where things stand, with the last update run's live status when there is one. */
export async function linkState(withRun = true): Promise<Link> {
  const r = await row();
  const t = token(r);
  const repo = r.repo ?? detectRepo();
  let run: RunInfo | null = r.run_started_at
    ? { id: r.run_id, version: r.run_version, url: r.run_url, startedAt: r.run_started_at, status: null, conclusion: null }
    : null;
  if (run && withRun && t && repo) run = await refreshRun(t, repo, r, run);
  return { repo, tokenHint: r.token_hint, connected: !!t && !!repo, autoUpdate: r.auto_update, connectedAt: r.connected_at, run };
}

/** Check the token can see the repository and its update workflow, then keep it (encrypted). */
export async function connect(rawToken: string, repoInput: string | null, userId: string): Promise<Link> {
  const t = rawToken.trim();
  const repo = (repoInput?.trim() || detectRepo()) ?? null;
  if (!repo || !isRepo(repo)) throw new UpdateError("Enter your Workloop repository as owner/name, for example acme/workloop.");
  const r = await gh<{ default_branch?: string }>(t, `/repos/${repo}`);
  if (r.status !== 200) throw explain(r.status, "read the repository", repo);
  const wf = await gh(t, `/repos/${repo}/actions/workflows/${WORKFLOW}`);
  let addedWorkflow = false;
  if (wf.status === 404) {
    // Vercel's copy can leave out workflow files, so the update workflow may be missing: add it.
    await addWorkflow(t, repo, r.body?.default_branch || "main");
    addedWorkflow = true;
  } else if (wf.status !== 200) throw explain(wf.status, "see the update workflow", repo);
  await save({
    repo,
    token_sealed: seal(t),
    token_hint: `…${t.slice(-4)}`,
    connected_by: userId,
    connected_at: new Date().toISOString(),
  });
  return { ...(await linkState(false)), addedWorkflow };
}

/**
 * Add .github/workflows/update-workloop.yml to the admin's repository, copied from the
 * official repository at the release this server runs (or main, for a build between
 * releases). Needs a token with Contents and Workflows write; the error says so if not.
 */
async function addWorkflow(t: string, repo: string, branch: string) {
  const path = `.github/workflows/${WORKFLOW}`;
  const upstream = upstreamRepo();
  let file: { content?: string; encoding?: string } | null = null;
  for (const ref of [`v${pkg.version}`, "main"]) {
    const f = await gh<{ content?: string; encoding?: string }>(null, `/repos/${upstream}/contents/${path}?ref=${encodeURIComponent(ref)}`);
    if (f.status === 200 && f.body?.content && f.body.encoding === "base64") {
      file = f.body;
      break;
    }
  }
  const manual = `Add the file ${path} from https://github.com/${upstream}/blob/main/${path} to ${repo} once, then connect again.`;
  if (!file?.content) throw new UpdateError(`Workloop couldn't get the "Update Workloop" workflow from ${upstream}. ${manual}`, 502);
  const put = await gh(t, `/repos/${repo}/contents/${path}`, {
    method: "PUT",
    body: { message: "Add the Update Workloop workflow (added by Workloop)", content: file.content.replace(/\s+/g, ""), branch },
  });
  if (put.status === 403 || put.status === 404) {
    throw new UpdateError(
      `${repo} doesn't have the "Update Workloop" workflow yet, and this token can't add it. Create a token with "Contents" and "Workflows" read and write (the Create a GitHub token link chooses them), or ${manual.charAt(0).toLowerCase()}${manual.slice(1)}`,
    );
  }
  if (put.status === 422) throw new UpdateError(`GitHub refused to add ${path} to ${repo} (the branch ${branch} may be protected). ${manual}`);
  if (put.status !== 200 && put.status !== 201) throw explain(put.status, "add the update workflow", repo);
}

export async function disconnect() {
  await save({ token_sealed: null, token_hint: null, connected_by: null, connected_at: null, auto_update: false });
}

export async function setAutoUpdate(on: boolean) {
  const r = await row();
  if (on && !token(r)) throw new UpdateError("Connect GitHub first.");
  await save({ auto_update: on });
}

/** Start "Update Workloop" in the admin's repository for this version. */
export async function startUpdate(version: string, upstream: string, userId: string | null): Promise<RunInfo> {
  const r = await row();
  const t = token(r);
  const repo = r.repo ?? detectRepo();
  if (!t || !repo) throw new UpdateError("Connect GitHub first, in Settings → Updates.");
  if (r.run_started_at && r.run_version === version && Date.now() - new Date(r.run_started_at).getTime() < 2 * 60_000) {
    throw new UpdateError(`The update to ${version} started a moment ago. Wait for it to finish.`, 409);
  }
  if (r.run_started_at && r.run_version === version && Date.now() - new Date(r.run_started_at).getTime() < 6 * 60 * 60_000) {
    // Opened again while it runs (another tab or admin, or the panel was closed): don't start it twice.
    const cur = await refreshRun(t, repo, r, { id: r.run_id, version: r.run_version, url: r.run_url, startedAt: r.run_started_at, status: null, conclusion: null });
    if (cur.status !== "completed") throw new UpdateError(`The update to ${version} is already running. Follow it here or on GitHub.`, 409);
  }
  const repoInfo = await gh<{ default_branch?: string }>(t, `/repos/${repo}`);
  if (repoInfo.status === 401) throw await tokenRefused();
  if (repoInfo.status !== 200) throw explain(repoInfo.status, "read the repository", repo);
  const ref = repoInfo.body?.default_branch ?? "main";
  const startedAt = new Date().toISOString();
  const d = await gh<{ workflow_run_id?: number; html_url?: string }>(t, `/repos/${repo}/actions/workflows/${WORKFLOW}/dispatches`, {
    method: "POST",
    body: { ref, inputs: { version, upstream } },
  });
  if (d.status === 401) throw await tokenRefused();
  if (d.status !== 200 && d.status !== 204) throw explain(d.status, "start the update workflow", repo);
  const id = d.body?.workflow_run_id ?? null;
  const url = d.body?.html_url ?? `https://github.com/${repo}/actions/workflows/${WORKFLOW}`;
  await save({ run_id: id, run_version: version, run_url: url, run_started_at: startedAt, run_by: userId });
  return { id, version, url, startedAt, status: "queued", conclusion: null };
}

/**
 * Stop the update that's running: GitHub cancels the "Update Workloop" run. Only while it's
 * waiting or merging; once it has finished, the release is merged and Vercel is deploying it.
 * The run is forgotten, so Update can start again straight away.
 */
export async function cancelUpdate(): Promise<void> {
  const r = await row();
  const t = token(r);
  const repo = r.repo ?? detectRepo();
  if (!t || !repo) throw new UpdateError("Connect GitHub first, in Settings → Updates.");
  if (!r.run_started_at) throw new UpdateError("No update is running.", 409);
  const run = await refreshRun(t, repo, r, { id: r.run_id, version: r.run_version, url: r.run_url, startedAt: r.run_started_at, status: null, conclusion: null });
  if (run.status === "completed") throw new UpdateError("The update already finished on GitHub, so it can't be cancelled. Vercel is deploying it now.", 409);
  if (run.id) {
    const c = await gh(t, `/repos/${repo}/actions/runs/${run.id}/cancel`, { method: "POST" });
    if (c.status === 401) throw await tokenRefused();
    if (c.status === 409) throw new UpdateError("The update already finished on GitHub, so it can't be cancelled. Vercel is deploying it now.", 409);
    if (c.status !== 202 && c.status !== 200) throw explain(c.status, "cancel the update workflow", repo);
  }
  // No run id yet: GitHub hasn't queued the run, so there's nothing to stop on its side.
  await save({ run_id: null, run_version: null, run_url: null, run_started_at: null, run_by: null });
}

type GhRun = { id: number; status: string; conclusion: string | null; html_url: string; created_at: string };

async function refreshRun(t: string, repo: string, r: Row, run: RunInfo): Promise<RunInfo> {
  try {
    let found: GhRun | null = null;
    if (r.run_id) {
      const g = await gh<GhRun>(t, `/repos/${repo}/actions/runs/${r.run_id}`);
      if (g.status === 200 && g.body) found = g.body;
    } else {
      // Older GitHub answers to a dispatch carry no run id: take the newest manual run started since.
      const l = await gh<{ workflow_runs?: GhRun[] }>(t, `/repos/${repo}/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&per_page=5`);
      const since = new Date(r.run_started_at!).getTime() - 60_000;
      found = (l.body?.workflow_runs ?? []).find((x) => new Date(x.created_at).getTime() >= since) ?? null;
      if (found) await save({ run_id: found.id, run_url: found.html_url });
    }
    if (!found) return { ...run, status: "queued" };
    return { ...run, id: found.id, url: found.html_url, status: found.status, conclusion: found.conclusion };
  } catch {
    return run;
  }
}

/** For the daily job: when automatic updates are on, start the newest release once. */
export async function autoUpdate(latest: string | null, newer: boolean, upstream: string): Promise<string | null> {
  if (!latest || !newer) return null;
  const r = await row();
  if (!r.auto_update || !token(r)) return null;
  if (r.run_version === latest && r.run_started_at && Date.now() - new Date(r.run_started_at).getTime() < 24 * 60 * 60_000) return null;
  await startUpdate(latest, upstream, null);
  return latest;
}

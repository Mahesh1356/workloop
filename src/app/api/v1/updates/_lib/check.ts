import "server-only";
import type { Db } from "@/lib/server/supabase";
import pkg from "../../../../../../package.json";
import { compareVersions, isSecurityRelease, normalizeVersion } from "./semver";

export const CURRENT_VERSION = normalizeVersion(process.env.NEXT_PUBLIC_WORKLOOP_VERSION || pkg.version);
const TWELVE_HOURS = 12 * 60 * 60 * 1000;

export type LatestRelease = { version: string | null; notes: string | null; url: string | null; security: boolean; checkedAt: string };

export function releasesRepo(): string {
  const r = process.env.WORKLOOP_RELEASES_REPO?.trim();
  return r && /^[\w.-]+\/[\w.-]+$/.test(r) ? r : "Mahesh1356/workloop";
}

export function deployRepo(): string | null {
  const r = process.env.WORKLOOP_DEPLOY_REPO?.trim();
  return r && /^[\w.-]+\/[\w.-]+$/.test(r) ? r : null;
}

/** Ask GitHub for the newest release. Any failure (404 for a private repo, rate limit, offline) returns null quietly. */
export async function fetchLatestRelease(repo = releasesRepo()): Promise<Omit<LatestRelease, "checkedAt"> | null> {
  try {
    const headers: Record<string, string> = { Accept: "application/vnd.github+json", "User-Agent": "workloop-update-check", "X-GitHub-Api-Version": "2022-11-28" };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers, signal: AbortSignal.timeout(5000), cache: "no-store" });
    if (!res.ok) return null;
    const j = (await res.json()) as { tag_name?: string; name?: string; body?: string; html_url?: string; draft?: boolean; prerelease?: boolean };
    if (!j.tag_name || j.draft || j.prerelease) return null;
    return {
      version: normalizeVersion(j.tag_name),
      notes: (j.body ?? "").slice(0, 8000) || null,
      url: j.html_url && j.html_url.startsWith("https://github.com/") ? j.html_url : null,
      security: isSecurityRelease(j.name, j.body),
    };
  } catch {
    return null;
  }
}

type Cached = { latest_version: string | null; latest_checked_at: string | null; latest_notes: string | null; latest_url: string | null; latest_security: boolean };

/**
 * The newest release, checked at most twice a day. The answer is cached in
 * workspace_settings (read on every call anyway), so all server copies share it.
 */
export async function latestRelease(db: Db, cached: Cached, force = false): Promise<LatestRelease> {
  const at = cached.latest_checked_at;
  if (!force && at && Date.now() - new Date(at).getTime() < TWELVE_HOURS) {
    return { version: cached.latest_version, notes: cached.latest_notes, url: cached.latest_url, security: cached.latest_security, checkedAt: at };
  }
  const found = await fetchLatestRelease();
  const checkedAt = new Date().toISOString();
  const memory: LatestRelease = found ? { ...found, checkedAt } : { version: null, notes: null, url: null, security: false, checkedAt };
  // Cache for other server copies; these columns are kept out of the activity log.
  await db
    .from("workspace_settings")
    .update({ latest_version: memory.version, latest_notes: memory.notes, latest_url: memory.url, latest_security: memory.security, latest_checked_at: checkedAt })
    .eq("id", 1);
  return memory;
}

export function isNewer(latest: string | null | undefined): boolean {
  return !!latest && compareVersions(latest, CURRENT_VERSION) > 0;
}

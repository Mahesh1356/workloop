import "server-only";
import { TRASH_DAYS } from "@/lib/shared/trash";
import { createServiceClient } from "./supabase";

const BUCKET = "workloop";
/** The database API returns at most this many rows per call. */
const PAGE = 1000;

export type PurgeResult = { projects: number; spaces: number; items: number; docs: number; milestones: number; forms: number; files: number };

/**
 * Delete for good what has been in the trash for 30 days: first the stored
 * files that belong to it, then the rows. Uses the service role.
 */
export async function purgeTrash(days = TRASH_DAYS): Promise<PurgeResult> {
  const db = createServiceClient();
  // Read every page first: once the rows are deleted, nothing says which files were theirs.
  const found = new Set<string>();
  for (let from = 0; ; from += PAGE) {
    const { data: files, error: fErr } = await db.rpc("trash_purge_files", { p_days: days }).order("path").range(from, from + PAGE - 1);
    if (fErr) throw fErr;
    for (const f of files ?? []) found.add(f.path);
    if ((files ?? []).length < PAGE) break;
  }
  const paths = [...found];
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await db.storage.from(BUCKET).remove(paths.slice(i, i + 100));
    if (error) throw error;
  }
  const { data, error } = await db.rpc("trash_purge", { p_days: days });
  if (error) throw error;
  return { ...(data as Omit<PurgeResult, "files">), files: paths.length };
}

/** The no-cron fallback: run the purge when an admin opens Trash, at most every 12 hours. */
export async function maybePurgeTrash(): Promise<void> {
  try {
    const db = createServiceClient();
    const { data: claimed } = await db.rpc("trash_purge_claim", { p_hours: 12 });
    if (claimed) await purgeTrash();
  } catch (e) {
    console.warn("[trash] purge skipped:", (e as Error).message);
  }
}

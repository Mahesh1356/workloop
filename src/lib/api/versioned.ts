import "server-only";
import type { Db } from "@/lib/server/supabase";
import type { Database } from "@/lib/db/types";
import { ApiError, fromDbError } from "./errors";

type Tables = Database["public"]["Tables"];
type VersionedTable = {
  [K in keyof Tables]: Tables[K]["Row"] extends { version: number; id: string } ? K : never;
}[keyof Tables];

/**
 * Save with a version check. The browser sends the version it started from;
 * if someone else saved first we return 409 version_conflict with the newer
 * record so the browser can merge different fields or ask "keep mine or theirs".
 */
export async function updateVersioned<T extends VersionedTable>(
  db: Db,
  table: T,
  id: string,
  version: number,
  patch: Tables[T]["Update"],
  select = "*",
): Promise<Tables[T]["Row"]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const q = (db.from(table) as any).update(patch).eq("id", id).eq("version", version).select(select).maybeSingle();
  const { data, error } = await q;
  if (error) throw fromDbError(error);
  if (data) return data as Tables[T]["Row"];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: current, error: e2 } = await (db.from(table) as any).select(select).eq("id", id).maybeSingle();
  if (e2) throw fromDbError(e2);
  if (!current) throw new ApiError("not_found", "Not found");
  if ((current as { version: number }).version === version) {
    // Row is visible and version matches, so the update was refused by policy.
    throw new ApiError("forbidden", "You don't have permission to change this");
  }
  throw new ApiError("version_conflict", "Someone else saved a newer version", { current });
}

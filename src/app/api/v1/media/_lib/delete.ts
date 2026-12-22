import "server-only";
import type { Db } from "@/lib/server/supabase";
import { mediaError, removeObjects } from "../../uploads/_lib/files";

/**
 * Remove files but keep each row as a tombstone (name, size and an optional
 * note stay, so ticket history reads "Image removed: <note>").
 * Order matters: Storage objects first (their policies need the live row),
 * then the rows (row level security: uploader, admins, parent admins).
 */
export async function tombstone(db: Db, userId: string, ids: string[], note: string | null | undefined) {
  const allowed = await db.rpc("media_deletable", { p_ids: ids });
  if (allowed.error) throw mediaError(allowed.error);
  const rows = allowed.data ?? [];
  if (!rows.length) return { deleted: [] as string[], skipped: ids, freed_bytes: 0, storage_ok: true };
  const storageOk = await removeObjects(db, rows.flatMap((r) => [r.file_path, r.thumb_path]));
  const patch: { deleted_at: string; deleted_by: string; note?: string } = { deleted_at: new Date().toISOString(), deleted_by: userId };
  const n = note?.trim();
  if (n) patch.note = n.slice(0, 500);
  const upd = await db
    .from("attachments")
    .update(patch)
    .in("id", rows.map((r) => r.id))
    .is("deleted_at", null)
    .select("id,size");
  if (upd.error) throw mediaError(upd.error);
  const done = new Set((upd.data ?? []).map((r) => r.id));
  return {
    deleted: [...done],
    skipped: ids.filter((id) => !done.has(id)),
    freed_bytes: (upd.data ?? []).reduce((s, r) => s + Number(r.size), 0),
    storage_ok: storageOk,
  };
}

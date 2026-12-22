import "server-only";
import { z } from "zod";
import * as Y from "yjs";
import type { Db } from "@/lib/server/supabase";
import { ApiError, forbidden, fromDbError, notFound } from "@/lib/api/errors";
import { rankBetween } from "@/lib/shared/rank";
import { assertDocSize, toPlainText } from "@/lib/shared/tiptap";
import { assertUpdate, contentFromState, fromB64, mergeState, serverHasExtra, toB64 } from "./yjs";

export const idParam = z.object({ id: z.uuid() });
export type Role = "admin" | "member" | "viewer";

export type DocState = { version: number; state: string | null; my_role: Role | null; deleted: boolean };

/** Version, Yjs state (base64) and my role for one doc; 404 when invisible. */
export async function docState(db: Db, id: string, need?: "edit" | "admin"): Promise<DocState> {
  const r = await db.rpc("doc_state", { p_doc: id }).maybeSingle();
  if (r.error) throw fromDbError(r.error);
  const row = r.data as DocState | null;
  if (!row || !row.my_role) throw notFound("Page not found");
  if (need === "edit" && row.my_role === "viewer") throw forbidden("You can only read pages in this space");
  if (need === "admin" && row.my_role !== "admin") throw forbidden("Only space admins can do this");
  return row;
}

export function decodeB64(s: string, what: string): Uint8Array {
  try {
    const u = fromB64(s);
    if (what === "update") assertUpdate(u);
    return u;
  } catch {
    throw new ApiError("bad_request", `The ${what} is not valid`);
  }
}

export type SaveResult = { version: number; snapshot: "new" | "updated" | "none"; snapshot_id: string | null; notified: number; updated_at: string };

type SaveInput = {
  update: Uint8Array;
  stateVector: Uint8Array | null;
  content: unknown;
  title?: string | null;
  snapshot?: "auto" | "restore" | "none";
  restoredFrom?: string | null;
  /** Use this content as is (restore), skipping the "server knows more" check. */
  trustContent?: boolean;
};

/**
 * Merge a Yjs update into the stored state and save. Merging is commutative,
 * so on a version race we simply re-read and merge again.
 */
export async function saveMerged(db: Db, id: string, input: SaveInput) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const st = await docState(db, id, "edit");
    if (st.deleted) throw new ApiError("bad_request", "This page is in the trash. Restore it to edit.");
    const stored = st.state ? fromB64(st.state) : null;
    const merged = mergeState(stored, input.update);
    const extra = !input.trustContent && input.stateVector ? serverHasExtra(stored, input.update, input.stateVector) : false;
    const content = extra ? contentFromState(merged) : input.content;
    try {
      assertDocSize(content);
    } catch {
      throw new ApiError("payload_too_large", "This page is too large to save");
    }
    const r = await db.rpc("save_doc", {
      p_doc: id,
      p_version: st.version,
      p_title: (input.title ?? null) as string,
      p_content: content as never,
      p_text: toPlainText(content),
      p_state: toB64(merged),
      p_snapshot: input.snapshot ?? "auto",
      p_restored_from: input.restoredFrom ?? undefined,
    });
    if (r.error) throw fromDbError(r.error);
    if (r.data) {
      const res = r.data as unknown as SaveResult;
      // Edits the client hasn't seen (e.g. live sync was down): send them back.
      let missing: string | null = null;
      if (extra && input.stateVector) {
        const diff = Y.diffUpdate(merged, input.stateVector);
        if (diff.byteLength < 2_000_000) missing = toB64(diff);
      }
      return { ...res, merged_from_server: extra, missing, state_vector: toB64(Y.encodeStateVectorFromUpdate(merged)), content: extra ? content : undefined };
    }
  }
  throw new ApiError("conflict", "This page is very busy right now; please try saving again");
}

/** Rank for a page placed between two siblings (or at the end of a parent's children). */
export async function rankFor(
  db: Db,
  spaceId: string,
  parentId: string | null,
  afterId?: string | null,
  beforeId?: string | null,
  exclude?: string,
): Promise<string> {
  const ids = [afterId, beforeId].filter((x): x is string => !!x);
  const pos = new Map<string, { position: string; parent_id: string | null }>();
  if (ids.length) {
    const r = await db.from("docs").select("id,position,parent_id").in("id", ids).eq("space_id", spaceId);
    if (r.error) throw fromDbError(r.error);
    for (const row of r.data ?? []) pos.set(row.id, { position: row.position, parent_id: row.parent_id });
  }
  const sameParent = (x?: { parent_id: string | null }) => !!x && (x.parent_id ?? null) === (parentId ?? null);
  const after = afterId && sameParent(pos.get(afterId)) ? pos.get(afterId)!.position : null;
  const before = beforeId && sameParent(pos.get(beforeId)) ? pos.get(beforeId)!.position : null;
  if (after && before && after < before) return rankBetween(after, before);

  const siblings = () => {
    let q = db.from("docs").select("position").eq("space_id", spaceId).is("deleted_at", null);
    q = parentId ? q.eq("parent_id", parentId) : q.is("parent_id", null);
    if (exclude) q = q.neq("id", exclude);
    return q;
  };
  if (after) {
    const r = await siblings().gt("position", after).order("position").limit(1);
    if (r.error) throw fromDbError(r.error);
    return rankBetween(after, r.data?.[0]?.position ?? null);
  }
  if (before) {
    const r = await siblings().lt("position", before).order("position", { ascending: false }).limit(1);
    if (r.error) throw fromDbError(r.error);
    return rankBetween(r.data?.[0]?.position ?? null, before);
  }
  const r = await siblings().order("position", { ascending: false }).limit(1);
  if (r.error) throw fromDbError(r.error);
  return rankBetween(r.data?.[0]?.position ?? null, null);
}

/** Find a ticket by id or key (WL-12) among tickets the caller can see. */
export async function resolveTicket(db: Db, idOrKey: { work_item_id?: string; key?: string }): Promise<string> {
  if (idOrKey.work_item_id) return idOrKey.work_item_id;
  const key = (idOrKey.key ?? "").toUpperCase();
  const [k, n] = key.split("-") as [string, string];
  const proj = await db.rpc("project_by_key", { p_key: k }).select("id").maybeSingle();
  if (proj.error) throw fromDbError(proj.error);
  if (!proj.data) throw notFound(`Ticket ${key} not found`);
  const it = await db
    .from("work_items")
    .select("id")
    .eq("project_id", (proj.data as { id: string }).id)
    .eq("number", Number(n))
    .is("deleted_at", null)
    .maybeSingle();
  if (it.error) throw fromDbError(it.error);
  if (!it.data) throw notFound(`Ticket ${key} not found`);
  return it.data.id;
}

export const ticketKey = z.string().trim().regex(/^[A-Za-z][A-Za-z0-9]{1,5}-\d{1,9}$/, "Use a ticket key like WL-12");

/** Like must(), for maybeSingle(): throws on error, 404 with `msg` on no row, and narrows away null. */
export function one<R extends { data: unknown; error: { code?: string; message?: string } | null }>(r: R, msg = "Not found"): NonNullable<R["data"]> {
  if (r.error) throw fromDbError(r.error);
  if (r.data === null || r.data === undefined) throw notFound(msg);
  return r.data as NonNullable<R["data"]>;
}

import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { ApiError, notFound } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import { version } from "@/lib/shared/schemas";
import { docState, idParam } from "../_lib/docs";
import { stateFromContent, toB64 } from "../_lib/yjs";

type Detail = { doc: { content: unknown; version: number }; ydoc_state: string | null; my_role: string };

/** The page with its content, Yjs state (base64), version, my role, path, public-link state and linked tickets. */
export const GET = route({ params: idParam }, async ({ db, params }) => {
  const detail = must(await db.rpc("doc_detail", { p_doc: params.id })) as unknown as Detail | null;
  if (!detail) throw notFound("Page not found");
  // A page that has content but no Yjs state yet (made outside the editor):
  // build the state once and store it, so every editor starts from the same one.
  if (!detail.ydoc_state && detail.doc.content && detail.my_role !== "viewer") {
    const state = toB64(stateFromContent(detail.doc.content));
    const u = await db
      .from("docs")
      .update({ ydoc_state: `\\x${Buffer.from(state, "base64").toString("hex")}` })
      .eq("id", params.id)
      .is("ydoc_state", null)
      .select("version")
      .maybeSingle();
    if (u.data) {
      detail.ydoc_state = state;
      detail.doc.version = u.data.version;
    } else {
      const again = must(await db.rpc("doc_detail", { p_doc: params.id })) as unknown as Detail;
      return again;
    }
  }
  return detail;
});

const patchBody = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    icon: z.string().max(16).nullable().optional(),
    version: version.optional(),
  })
  .refine((b) => b.title !== undefined || b.icon !== undefined, "Nothing to change");

/**
 * Rename or change the icon. Live saves bump the version often, so these two
 * simple fields are last-write-wins unless the caller sends a version.
 */
export const PATCH = route({ params: idParam, body: patchBody }, async ({ db, params, body, user }) => {
  await docState(db, params.id, "edit");
  const { version: v, ...patch } = body;
  if (v) {
    const doc = await updateVersioned(db, "docs", params.id, v, { ...patch, updated_by: user.id }, "id,title,icon,version,updated_at");
    return { doc };
  }
  const doc = must(
    await db.from("docs").update({ ...patch, updated_by: user.id }).eq("id", params.id).select("id,title,icon,version,updated_at").maybeSingle(),
  );
  return { doc };
});

/** Move the page and its sub-pages to the trash (space editors). */
export const DELETE = route({ params: idParam }, async ({ db, params }) => {
  const st = await docState(db, params.id, "edit");
  if (st.deleted) throw new ApiError("conflict", "This page is already in the trash");
  const n = must(await db.rpc("trash_doc", { p_doc: params.id, p_trash: true }));
  return { ok: true, trashed: n };
});

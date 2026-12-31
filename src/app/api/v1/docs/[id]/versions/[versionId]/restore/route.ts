import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { docState, saveMerged, one } from "../../../../_lib/docs";
import { fromB64, restoreState, toB64 } from "../../../../_lib/yjs";

const params = z.object({ id: z.uuid(), versionId: z.uuid() });

/**
 * Restore an old version. This writes a new edit (and a new version entry
 * "restored from ..."); history is never deleted. Live editors receive the
 * returned Yjs update and merge it like any other edit.
 */
export const POST = route({ usage: "doc_version_restored", params }, async ({ db, params }) => {
  const st = await docState(db, params.id, "edit");
  if (st.deleted) throw new ApiError("bad_request", "Restore the page from the trash first");
  const v = one(await db.from("doc_versions").select("id,title,content").eq("id", params.versionId).eq("doc_id", params.id).maybeSingle(), "Version not found");
  const content = v.content ?? { type: "doc", content: [] };
  let update: Uint8Array;
  try {
    update = restoreState(st.state ? fromB64(st.state) : null, content).update;
  } catch {
    throw new ApiError("bad_request", "This version can't be restored (its content doesn't fit the editor)");
  }
  const res = await saveMerged(db, params.id, {
    update,
    stateVector: null,
    content,
    title: v.title,
    snapshot: "restore",
    restoredFrom: v.id,
    trustContent: true,
  });
  return { ...res, update: toB64(update), content, title: v.title };
});

import { route, must } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { docState, idParam } from "../../_lib/docs";

/** Bring a page (and the sub-pages trashed with it) back from the trash. */
export const POST = route({ params: idParam }, async ({ db, params }) => {
  const st = await docState(db, params.id, "edit");
  if (!st.deleted) throw new ApiError("conflict", "This page is not in the trash");
  const n = must(await db.rpc("trash_doc", { p_doc: params.id, p_trash: false }));
  return { ok: true, restored: n };
});

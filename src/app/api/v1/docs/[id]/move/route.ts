import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { idParam, docState, rankFor, one } from "../../_lib/docs";

const body = z.object({
  parent_id: z.uuid().nullable(),
  after_id: z.uuid().nullable().optional(),
  before_id: z.uuid().nullable().optional(),
});

/** Reorder or re-parent a page in the tree. Changes one row (fractional rank). */
export const POST = route({ usage: "doc_moved", params: idParam, body }, async ({ db, params, body }) => {
  await docState(db, params.id, "edit");
  const cur = one(await db.from("docs").select("space_id").eq("id", params.id).maybeSingle(), "Page not found");
  const position = await rankFor(db, cur.space_id, body.parent_id, body.after_id, body.before_id, params.id);
  const doc = must(
    await db
      .from("docs")
      .update({ parent_id: body.parent_id, position })
      .eq("id", params.id)
      .select("id,parent_id,position,version")
      .single(),
  );
  return { doc };
});

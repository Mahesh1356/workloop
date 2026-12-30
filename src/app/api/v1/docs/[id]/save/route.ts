import { z } from "zod";
import { route } from "@/lib/api/route";
import { tiptapDoc } from "@/lib/shared/schemas";
import { decodeB64, idParam, saveMerged } from "../../_lib/docs";

const b64 = z.string().max(6_000_000).regex(/^[A-Za-z0-9+/]*={0,2}$/, "Must be base64");
const body = z.object({
  update: b64.min(1),
  state_vector: b64.optional(),
  content: tiptapDoc,
  title: z.string().trim().max(300).optional(),
});

/**
 * Autosave from the editor: merges the Yjs update into the stored state
 * (Y.mergeUpdates), stores content + plain text, bumps the version, keeps a
 * snapshot at most every 5 minutes per person and notifies new @mentions.
 */
export const POST = route({ usage: "doc_saved", params: idParam, body, maxBody: 4_400_000 }, async ({ db, params, body }) => {
  const update = decodeB64(body.update, "update");
  const sv = body.state_vector ? decodeB64(body.state_vector, "state vector") : null;
  return saveMerged(db, params.id, { update, stateVector: sv, content: body.content, title: body.title || null });
});

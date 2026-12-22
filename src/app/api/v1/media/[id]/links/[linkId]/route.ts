import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { mediaError } from "../../../../uploads/_lib/files";

const params = z.object({ id: z.uuid(), linkId: z.uuid() });

/** Unlink a reused file from a ticket or doc. The file itself stays. */
export const DELETE = route({ params }, async ({ db, params: p }) => {
  const r = await db.from("attachment_links").delete().eq("id", p.linkId).eq("attachment_id", p.id).select("id");
  if (r.error) throw mediaError(r.error);
  if (!r.data?.length) throw new ApiError("not_found", "Link not found, or you can't remove it");
  return { ok: true };
});

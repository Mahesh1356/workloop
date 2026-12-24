import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { notFound } from "@/lib/api/errors";

/** Remove a connected AI app: its tokens stop working at once. */
export const DELETE = route({ params: z.object({ id: z.uuid() }) }, async ({ db, params }) => {
  const { data: row } = await db.from("oauth_grants").select("id").eq("id", params.id).is("revoked_at", null).maybeSingle();
  if (!row) throw notFound("Connected app not found");
  must(await db.rpc("oauth_grant_revoke", { p_id: params.id }));
  return { ok: true };
});

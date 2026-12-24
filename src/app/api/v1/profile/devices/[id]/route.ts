import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { notFound } from "@/lib/api/errors";

/** Remove one of my phones: it's signed out at once and has to sign in again. */
export const DELETE = route({ params: z.object({ id: z.uuid() }) }, async ({ db, params }) => {
  const { data: row } = await db.from("app_sessions").select("id").eq("id", params.id).is("revoked_at", null).maybeSingle();
  if (!row) throw notFound("Phone not found");
  must(await db.rpc("app_session_revoke", { p_id: params.id }));
  return { ok: true };
});

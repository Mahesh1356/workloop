import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { notFound } from "@/lib/api/errors";

/** Revoke one of my tokens. It stops working at once. */
export const DELETE = route({ params: z.object({ id: z.uuid() }) }, async ({ db, params }) => {
  const rows = must(
    await db.from("personal_access_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", params.id).is("revoked_at", null).select("id"),
  );
  if (!rows.length) throw notFound("Token not found or already revoked");
  return { ok: true };
});

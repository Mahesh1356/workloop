import { route, must } from "@/lib/api/route";
import { notFound } from "@/lib/api/errors";
import type { FileAnswer } from "@/lib/shared/forms";
import { BUCKET } from "@/app/api/v1/uploads/_lib/files";
import { RESPONSE_COLS, loadManagedForm, responseParams } from "../../../_lib/forms";

/** One response (form managers). */
export const GET = route({ params: responseParams }, async ({ db, params, user }) => {
  await loadManagedForm(db, params.id, user);
  const response = must(await db.from("form_responses").select(RESPONSE_COLS).eq("id", params.rid).eq("form_id", params.id).maybeSingle(), "Response not found");
  return { response };
});

/** Delete a response and its uploaded files. A ticket made from it stays. */
export const DELETE = route({ params: responseParams }, async ({ db, params, user, service }) => {
  await loadManagedForm(db, params.id, user);
  const rows = must(await db.from("form_responses").delete().eq("id", params.rid).eq("form_id", params.id).select("id,answers"));
  if (!rows.length) throw notFound("Response not found");
  const paths = Object.values((rows[0]!.answers ?? {}) as Record<string, unknown>)
    .flatMap((v) => (Array.isArray(v) ? v : []))
    .filter((v): v is FileAnswer => !!v && typeof v === "object" && typeof (v as FileAnswer).path === "string")
    .map((f) => f.path)
    .filter((p) => p.startsWith(`forms/${params.id}/`));
  if (paths.length) {
    const r = await service().storage.from(BUCKET).remove(paths);
    if (r.error) console.error("[forms] couldn't remove files", r.error.message);
  }
  return { ok: true };
});

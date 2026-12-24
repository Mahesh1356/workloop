import { NextResponse } from "next/server";
import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { notFound } from "@/lib/api/errors";
import type { FileAnswer } from "@/lib/shared/forms";
import { BUCKET } from "@/app/api/v1/uploads/_lib/files";
import { loadManagedForm, responseParams } from "../../../../_lib/forms";

const query = z.object({ field: z.string().regex(/^[a-z0-9]{4,16}$/), i: z.coerce.number().int().min(0).max(20).default(0) });

/** Open a file someone uploaded with a response: a 5-minute signed link (form managers). */
export const GET = route({ params: responseParams, query }, async ({ db, params, query: q, user, service }) => {
  await loadManagedForm(db, params.id, user);
  const r = must(await db.from("form_responses").select("answers").eq("id", params.rid).eq("form_id", params.id).maybeSingle(), "Response not found");
  const list = (((r as unknown as { answers: Record<string, unknown> }).answers)[q.field] ?? []) as FileAnswer[];
  const file = Array.isArray(list) ? list[q.i] : undefined;
  if (!file || typeof file.path !== "string" || !file.path.startsWith(`forms/${params.id}/`)) throw notFound("File not found");
  const signed = await service().storage.from(BUCKET).createSignedUrl(file.path, 300, { download: file.name });
  if (signed.error || !signed.data) throw notFound("File not found");
  return NextResponse.redirect(signed.data.signedUrl, 302);
});

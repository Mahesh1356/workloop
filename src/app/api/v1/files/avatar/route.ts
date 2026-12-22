import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/lib/api/route";
import { notFound } from "@/lib/api/errors";
import { BUCKET, REDIRECT_MAX_AGE, VIEW_TTL } from "../../uploads/_lib/files";

const query = z.object({
  path: z
    .string()
    .max(300)
    .regex(/^pub\/(avatars|logo)\/[A-Za-z0-9._\-/]+$/, "Invalid path")
    .refine((p) => !p.includes(".."), "Invalid path"),
});

/** Avatars and the workspace logo: signed-in people only, redirect to a 1-hour Storage link. */
export const GET = route({ query }, async ({ db, query: q }) => {
  const s = await db.storage.from(BUCKET).createSignedUrl(q.path, VIEW_TTL);
  if (s.error || !s.data?.signedUrl) throw notFound("Image not found");
  return new NextResponse(null, {
    status: 302,
    headers: { Location: s.data.signedUrl, "Cache-Control": `private, max-age=${REDIRECT_MAX_AGE}` },
  });
});

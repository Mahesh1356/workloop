import { NextResponse } from "next/server";
import { route } from "@/lib/api/route";
import { cleanHtml } from "@/lib/server/sanitize";
import { docToHtml } from "@/app/api/v1/docs/_lib/html";
import { findPublicDoc, publicHeaders, rewritePublicAttachments, tokenParam } from "../_lib/public";

/** A public read-only page: title and sanitized HTML. No sign-in; rate limited per IP. */
export const GET = route({ auth: "public", params: tokenParam, limit: "public_doc" }, async ({ params, service }) => {
  const doc = await findPublicDoc(service(), params.token);
  const html = cleanHtml(docToHtml(rewritePublicAttachments(doc.content, params.token)));
  return publicHeaders(NextResponse.json({ title: doc.title, icon: doc.icon, html, updated_at: doc.updated_at }));
});

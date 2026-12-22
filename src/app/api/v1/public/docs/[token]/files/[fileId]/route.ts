import { z } from "zod";
import { NextResponse } from "next/server";
import { route } from "@/lib/api/route";
import { notFound } from "@/lib/api/errors";
import { findPublicDoc, publicHeaders } from "../../../_lib/public";

const params = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{40,64}$/), fileId: z.uuid() });

/** An image on a public page: only files attached to that page, via a 1-hour storage link. */
export const GET = route(
  { auth: "public", params, query: z.object({ thumb: z.literal("1").optional() }), limit: "public_doc" },
  async ({ params, query, service }) => {
    const svc = service();
    const doc = await findPublicDoc(svc, params.token);
    const a = await svc
      .from("attachments")
      .select("file_path,thumb_path,mime")
      .eq("id", params.fileId)
      .eq("doc_id", doc.id)
      .eq("status", "ready")
      .is("deleted_at", null)
      .maybeSingle();
    if (a.error || !a.data || !a.data.mime.startsWith("image/") || a.data.mime.includes("svg")) throw notFound("File not found");
    const path = query.thumb && a.data.thumb_path ? a.data.thumb_path : a.data.file_path;
    const signed = await svc.storage.from("workloop").createSignedUrl(path, 3600);
    if (signed.error || !signed.data) throw notFound("File not found");
    const res = NextResponse.redirect(signed.data.signedUrl, 302);
    res.headers.set("Cache-Control", "private, max-age=3000");
    return publicHeaders(res);
  },
);

import { z } from "zod";
import { NextResponse } from "next/server";
import { route } from "@/lib/api/route";
import { notFound } from "@/lib/api/errors";
import { isMarkdownFile } from "@/lib/shared/markdown-file";
import { BUCKET, readMarkdownFile, VIEW_TTL } from "../../../../../uploads/_lib/files";
import { findPublicDoc, hasMarkdownAttachment, publicHeaders } from "../../../_lib/public";

const params = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{40,64}$/), fileId: z.uuid() });

/** Public page images and Markdown blocks, limited to attachments on the shared page. */
export const GET = route(
  { auth: "public", params, query: z.object({ thumb: z.literal("1").optional(), preview: z.literal("markdown").optional() }), limit: "public_doc" },
  async ({ params, query, service }) => {
    const svc = service();
    const doc = await findPublicDoc(svc, params.token);
    const a = await svc
      .from("attachments")
      .select("file_path,thumb_path,file_name,mime,size")
      .eq("id", params.fileId)
      .eq("doc_id", doc.id)
      .eq("status", "ready")
      .is("deleted_at", null)
      .maybeSingle();
    if (a.error || !a.data) throw notFound("File not found");
    const file = a.data;
    const markdown = isMarkdownFile(file.file_name, file.mime) && hasMarkdownAttachment(doc.content, params.fileId);
    if (query.preview) {
      if (!markdown) throw notFound("File not found");
      return publicHeaders(NextResponse.json(await readMarkdownFile(svc, file.file_path, Number(file.size))));
    }
    const image = file.mime.startsWith("image/") && !file.mime.includes("svg");
    if (!image && !markdown) throw notFound("File not found");
    const path = image && query.thumb && file.thumb_path ? file.thumb_path : file.file_path;
    const signed = await svc.storage.from(BUCKET).createSignedUrl(path, VIEW_TTL, markdown ? { download: file.file_name } : undefined);
    if (signed.error || !signed.data) throw notFound("File not found");
    const res = NextResponse.redirect(signed.data.signedUrl, 302);
    res.headers.set("Cache-Control", "private, max-age=3000");
    return publicHeaders(res);
  },
);

import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, notFound } from "@/lib/api/errors";
import { isInline } from "@/lib/shared/file-rules";
import { BUCKET, mediaError, REDIRECT_MAX_AGE, VIEW_TTL } from "../../uploads/_lib/files";
import { tombstone } from "../../media/_lib/delete";

const params = z.object({ id: z.uuid() });
const query = z.object({ thumb: z.string().optional(), download: z.string().optional() });

/**
 * Stable address of a stored file. We check access (row level security), then
 * redirect to a Storage link valid for 1 hour; the redirect itself may be
 * cached by the browser for 50 minutes so images aren't fetched again.
 */
export const GET = route({ params, query }, async ({ db, params: p, query: q }) => {
  const r = await db
    .from("attachments")
    .select("id,file_path,thumb_path,file_name,mime,status,deleted_at,note")
    .eq("id", p.id)
    .maybeSingle();
  if (r.error) throw mediaError(r.error);
  const a = r.data;
  if (!a || a.status !== "ready") throw notFound("File not found");
  if (a.deleted_at) {
    if (a.mime.startsWith("image/")) return removedImage(a.note);
    throw new ApiError("not_found", a.note ? `This file was removed: ${a.note}` : "This file was removed");
  }
  const wantThumb = q.thumb === "1" && !!a.thumb_path;
  const path = wantThumb ? a.thumb_path! : a.file_path;
  const inline = wantThumb || (isInline(a.mime) && q.download !== "1");
  const s = await db.storage.from(BUCKET).createSignedUrl(path, VIEW_TTL, inline ? undefined : { download: a.file_name });
  if (s.error || !s.data?.signedUrl) throw notFound("File not found");
  return new NextResponse(null, {
    status: 302,
    headers: { Location: s.data.signedUrl, "Cache-Control": `private, max-age=${REDIRECT_MAX_AGE}` },
  });
});

const patchBody = z.object({ note: z.string().max(500).nullable() });

/** Edit the file's note (like alt text). */
export const PATCH = route({ params, body: patchBody }, async ({ db, params: p, body }) => {
  const note = body.note?.trim() || null;
  const r = await db.from("attachments").update({ note }).eq("id", p.id).select("id,note,version").maybeSingle();
  if (r.error) throw mediaError(r.error);
  if (!r.data) throw new ApiError("forbidden", "You can't edit this file");
  return { file: r.data };
});

const delBody = z.object({ note: z.string().max(500).nullish() });

/** Remove the file from Storage; the row stays as a tombstone with the optional note. The JSON body is optional. */
export const DELETE = route({ params }, async ({ db, user, params: p, req }) => {
  const text = await req.text();
  let raw: unknown = {};
  try {
    raw = text ? JSON.parse(text) : {};
  } catch {
    throw new ApiError("bad_request", "Body must be JSON");
  }
  const parsed = delBody.safeParse(raw);
  if (!parsed.success) throw new ApiError("bad_request", "Invalid body");
  const body = parsed.data;
  const exists = await db.from("attachments").select("id,deleted_at").eq("id", p.id).maybeSingle();
  if (exists.error) throw mediaError(exists.error);
  if (!exists.data) throw notFound("File not found");
  if (exists.data.deleted_at) throw new ApiError("conflict", "This file was already removed");
  const out = await tombstone(db, user.id, [p.id], body.note);
  if (!out.deleted.length) throw new ApiError("forbidden", "Only the uploader or an admin can remove this file");
  return out;
});

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** A small placeholder so images embedded in descriptions and docs don't show as broken. */
function removedImage(note: string | null) {
  const text = note ? (note.length > 70 ? `${note.slice(0, 69)}…` : note) : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="120" viewBox="0 0 480 120"><rect x="0.5" y="0.5" width="479" height="119" rx="10" fill="#f4f4f5" stroke="#d4d4d8" stroke-dasharray="4 4"/><text x="240" y="${text ? 54 : 66}" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="15" font-weight="600" fill="#52525b">Image removed</text>${text ? `<text x="240" y="80" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="13" fill="#71717a">${esc(text)}</text>` : ""}</svg>`;
  return new NextResponse(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=300",
    },
  });
}

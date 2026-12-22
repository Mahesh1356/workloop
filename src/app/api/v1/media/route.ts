import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { must, mediaError } from "../uploads/_lib/files";
import { tombstone } from "./_lib/delete";

const query = z.object({
  scope: z.enum(["all", "mine"]).default("mine"),
  kind: z.enum(["image", "pdf", "document", "archive", "design", "other", "video"]).optional(),
  min_size: z.coerce.number().int().min(0).optional(),
  max_size: z.coerce.number().int().min(0).optional(),
  project_id: z.uuid().optional(),
  unused: z.enum(["1", "true", "0", "false"]).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  q: z.string().trim().max(100).optional(),
  status: z.enum(["active", "deleted", "all"]).default("active"),
  sort: z.enum(["created_at", "size", "name"]).default("created_at"),
  dir: z.enum(["asc", "desc"]).default("desc"),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

/**
 * Media library: every stored file with where it is used. Filtering, sorting,
 * paging and totals all happen in Postgres (media_list, caller's RLS applies).
 * Admins may ask for scope=all; everyone else sees their own uploads.
 */
export const GET = route({ query }, async ({ db, user, query: q }) => {
  const admin = user.role === "owner" || user.role === "admin";
  if (q.scope === "all" && !admin) throw new ApiError("forbidden", "Only admins can see everyone's files");
  const to = q.to ? addDay(q.to) : undefined;
  const res = must(
    await db.rpc("media_list", {
      p: {
        scope: q.scope,
        kind: q.kind ?? null,
        min_size: q.min_size ?? null,
        max_size: q.max_size ?? null,
        project_id: q.project_id ?? null,
        unused: q.unused === "1" || q.unused === "true",
        from: q.from ?? null,
        to: to ?? null,
        q: q.q || null,
        status: q.status,
        sort: q.sort,
        dir: q.dir,
        limit: q.limit,
        offset: q.offset,
      },
    }),
  );
  return res;
});

function addDay(d: string) {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, day! + 1)).toISOString().slice(0, 10);
}

const ids = z.array(z.uuid()).min(1).max(200);

/** Bulk edit: set (or clear) the note on many files. */
export const PATCH = route({ body: z.object({ ids, note: z.string().max(500).nullable() }) }, async ({ db, body }) => {
  const note = body.note?.trim() || null;
  const r = await db.from("attachments").update({ note }).in("id", body.ids).select("id");
  if (r.error) throw mediaError(r.error);
  const done = new Set((r.data ?? []).map((x) => x.id));
  return { updated: [...done], skipped: body.ids.filter((i) => !done.has(i)) };
});

/** Bulk delete: files leave Storage, rows stay as tombstones (with the optional note). */
export const DELETE = route({ body: z.object({ ids, note: z.string().max(500).nullish() }) }, async ({ db, user, body }) => {
  return tombstone(db, user.id, [...new Set(body.ids)], body.note);
});

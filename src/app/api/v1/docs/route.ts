import { z } from "zod";
import { NextResponse } from "next/server";
import { route, must } from "@/lib/api/route";
import { ApiError, forbidden, fromDbError } from "@/lib/api/errors";
import { requireSpaceRole } from "../spaces/_lib/spaces";
import { rankFor } from "./_lib/docs";

const listQuery = z.object({
  recent: z.literal("1").optional(),
  work_item_id: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

/** Recently edited pages (?recent=1) or pages linked to a ticket (?work_item_id=). */
export const GET = route({ query: listQuery }, async ({ db, query }) => {
  if (query.work_item_id) {
    const rows = must(
      await db
        .from("doc_links")
        .select("created_at,doc:docs!inner(id,title,icon,space_id,updated_at,deleted_at)")
        .eq("work_item_id", query.work_item_id)
        .is("doc.deleted_at", null)
        .order("created_at"),
    );
    return { docs: rows.map((r) => ({ ...r.doc, linked_at: r.created_at })) };
  }
  if (query.recent) {
    const docs = must(
      await db
        .from("docs")
        .select("id,title,icon,space_id,updated_at,updated_by,space:spaces!inner(name,icon,deleted_at)")
        .is("deleted_at", null)
        .is("space.deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(query.limit),
    );
    return { docs };
  }
  throw new ApiError("bad_request", "Use ?recent=1 or ?work_item_id=");
});

const createBody = z.object({
  space_id: z.uuid(),
  parent_id: z.uuid().nullable().optional(),
  after_id: z.uuid().nullable().optional(),
  title: z.string().trim().max(300).optional(),
  icon: z.string().max(16).nullable().optional(),
});

/** Create a page (space editors), at the end of its parent or after a sibling. */
export const POST = route({ usage: "doc_created", body: createBody }, async ({ db, body, user }) => {
  const role = await requireSpaceRole(db, body.space_id);
  if (role === "viewer") throw forbidden("You can only read pages in this space");
  const parent = body.parent_id ?? null;
  const position = await rankFor(db, body.space_id, parent, body.after_id ?? null, null);
  const r = await db
    .from("docs")
    .insert({ space_id: body.space_id, parent_id: parent, title: body.title || "Untitled", icon: body.icon ?? null, position, created_by: user.id, updated_by: user.id })
    .select("id,space_id,parent_id,title,icon,position,version,updated_at")
    .single();
  if (r.error) throw fromDbError(r.error);
  return NextResponse.json({ doc: r.data }, { status: 201 });
});

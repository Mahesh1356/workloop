import { z } from "zod";
import { NextResponse } from "next/server";
import { route, must } from "@/lib/api/route";
import { ApiError, fromDbError } from "@/lib/api/errors";
import { docState, idParam, resolveTicket, ticketKey, one } from "../../_lib/docs";

const body = z
  .object({ work_item_id: z.uuid().optional(), key: ticketKey.optional() })
  .refine((b) => b.work_item_id || b.key, "Pick a ticket to link");

/** Link a ticket to this page (shows on both sides). */
export const POST = route({ params: idParam, body }, async ({ db, params, body, user }) => {
  await docState(db, params.id);
  const workItemId = await resolveTicket(db, body);
  const r = await db.from("doc_links").insert({ doc_id: params.id, work_item_id: workItemId, created_by: user.id });
  if (r.error) {
    const e = fromDbError(r.error);
    if (e.code === "conflict") throw new ApiError("conflict", "This ticket is already linked");
    if (e.code === "forbidden") throw new ApiError("forbidden", "You need edit access to the page or the ticket to link them");
    throw e;
  }
  const item = one(
    await db
      .from("work_items")
      .select("id,number,title,priority,project:projects(key),status:statuses(name,color,category)")
      .eq("id", workItemId)
      .maybeSingle(),
    "Ticket not found",
  );
  const key = `${(item.project as { key: string } | null)?.key ?? "?"}-${item.number}`;
  return NextResponse.json(
    { link: { work_item_id: item.id, key, title: item.title, project_key: (item.project as { key: string } | null)?.key, number: item.number, status: item.status, priority: item.priority } },
    { status: 201 },
  );
});

/** Unlink: DELETE ?work_item_id=... */
export const DELETE = route({ params: idParam, query: z.object({ work_item_id: z.uuid() }) }, async ({ db, params, query }) => {
  const rows = must(await db.from("doc_links").delete().eq("doc_id", params.id).eq("work_item_id", query.work_item_id).select("doc_id"));
  if (!rows.length) throw new ApiError("not_found", "Link not found or you can't remove it");
  return { ok: true };
});

import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { ApiError, badRequest, fromDbError, notFound } from "@/lib/api/errors";
import { uuid } from "@/lib/shared/schemas";
import { idParam } from "../../_lib/items";

const body = z
  .object({
    kind: z.enum(["blocks", "blocked_by", "relates", "duplicates", "duplicated_by"]),
    target_id: uuid.optional(),
    target_key: z.string().trim().regex(/^[A-Za-z][A-Za-z0-9]{1,5}-\d{1,9}$/, "Use a ticket key like WL-12").optional(),
  })
  .refine((b) => b.target_id || b.target_key, "Pick a ticket to link");

/** Link two tickets. "blocked by" and "duplicated by" are stored as the reverse link. */
export const POST = route({ usage: "ticket_linked", params: idParam, body }, async ({ db, params, body, user }) => {
  let target = body.target_id;
  if (!target && body.target_key) {
    const [k, n] = body.target_key.toUpperCase().split("-") as [string, string];
    const proj = await db.rpc("project_by_key", { p_key: k }).select("id").maybeSingle();
    if (proj.error) throw fromDbError(proj.error);
    if (!proj.data) throw notFound(`Ticket ${body.target_key.toUpperCase()} not found`);
    const it = await db.from("work_items").select("id").eq("project_id", (proj.data as { id: string }).id).eq("number", Number(n)).maybeSingle();
    if (it.error) throw fromDbError(it.error);
    if (!it.data) throw notFound(`Ticket ${body.target_key.toUpperCase()} not found`);
    target = it.data.id;
  }
  if (target === params.id) throw badRequest("A ticket can't link to itself");
  const reverse = body.kind === "blocked_by" || body.kind === "duplicated_by";
  const kind = body.kind === "blocked_by" ? "blocks" : body.kind === "duplicated_by" ? "duplicates" : body.kind;
  const from_id = reverse ? target! : params.id;
  const to_id = reverse ? params.id : target!;
  const r = await db.from("work_item_links").insert({ from_id, to_id, kind, created_by: user.id }).select("id,kind").single();
  if (r.error) {
    const e = fromDbError(r.error);
    if (e.code === "conflict") throw new ApiError("conflict", "These tickets are already linked that way");
    throw e;
  }
  return Response.json({ link: { id: r.data.id, kind: body.kind, target_id: target } }, { status: 201 });
});

/** Remove a link: DELETE ?link_id=... (must touch this ticket). */
export const DELETE = route({ params: idParam, query: z.object({ link_id: uuid }) }, async ({ db, params, query }) => {
  const rows = must(
    await db.from("work_item_links").delete().eq("id", query.link_id).or(`from_id.eq.${params.id},to_id.eq.${params.id}`).select("id"),
  );
  if (!rows.length) throw new ApiError("not_found", "Link not found or you can't remove it");
  return { ok: true };
});

import { z } from "zod";
import { route } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";
import { ITEM_LIST_COLS } from "../items/_lib/items";
import { WQL_DOC_COLS, WQL_FORM_COLS, applyWql, compileWql, wqlContext } from "@/lib/server/wql";

/**
 * WL-31: run a WQL query across every project, doc space and form you can see.
 * `kind = doc` or `kind = form` switches from tickets to docs or forms.
 * A mistake answers 400 with details.start/end pointing at the wrong word.
 */
export const GET = route(
  {
    query: z.object({
      q: z.string().max(2000).default(""),
      limit: z.coerce.number().int().min(1).max(500).default(50),
      offset: z.coerce.number().int().min(0).max(100_000).default(0),
    }),
  },
  async ({ db, query, user }) => {
    const compiled = await compileWql(db, query.q, await wqlContext(db, user.id));
    const end = query.offset + query.limit - 1;
    const sorted = compiled.order.length > 0;

    if (compiled.kind === "doc") {
      let qb = applyWql(db.from("docs").select(WQL_DOC_COLS, { count: "exact" }).is("deleted_at", null), compiled);
      if (!sorted) qb = qb.order("updated_at", { ascending: false });
      const r = await qb.order("id").range(query.offset, end);
      if (r.error) throw fromDbError(r.error);
      return { kind: "doc", items: r.data ?? [], total: r.count ?? 0 };
    }
    if (compiled.kind === "form") {
      let qb = applyWql(db.from("forms").select(WQL_FORM_COLS, { count: "exact" }).is("deleted_at", null), compiled);
      if (!sorted) qb = qb.order("updated_at", { ascending: false });
      const r = await qb.order("id").range(query.offset, end);
      if (r.error) throw fromDbError(r.error);
      return { kind: "form", items: r.data ?? [], total: r.count ?? 0 };
    }
    let qb = applyWql(db.from("work_item_list").select(ITEM_LIST_COLS, { count: "exact" }).is("deleted_at", null), compiled);
    if (!sorted) qb = qb.order("updated_at", { ascending: false });
    const r = await qb.order("id").range(query.offset, end);
    if (r.error) throw fromDbError(r.error);
    return { kind: "ticket", items: r.data ?? [], total: r.count ?? 0 };
  },
);

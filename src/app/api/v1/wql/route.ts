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
    usage: "wql_query_run",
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
    const items = (r.data ?? []) as unknown as { status_id: string; project_id: string }[];
    // Names for the statuses and projects on this page, so the list needs no other call.
    const sids = [...new Set(items.map((i) => i.status_id))];
    const pids = [...new Set(items.map((i) => i.project_id))];
    const [st, pr] = await Promise.all([
      sids.length ? db.from("statuses").select("id,name,category,color").in("id", sids) : Promise.resolve({ data: [], error: null }),
      pids.length ? db.from("projects").select("id,key,name,icon,color").in("id", pids) : Promise.resolve({ data: [], error: null }),
    ]);
    if (st.error) throw fromDbError(st.error);
    if (pr.error) throw fromDbError(pr.error);
    return { kind: "ticket", items, total: r.count ?? 0, statuses: st.data ?? [], projects: pr.data ?? [] };
  },
);

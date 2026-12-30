import { z } from "zod";
import { route, must } from "@/lib/api/route";

/** Quick find: ticket keys and titles, docs, projects. Full-text search runs in Postgres. */
export const GET = route({ usage: "search_used", query: z.object({ q: z.string().max(200).default(""), limit: z.coerce.number().int().min(1).max(50).default(20) }) }, async ({ db, query }) => {
  const results = must(await db.rpc("quick_search", { q: query.q, lim: query.limit }));
  return { results };
});

import { z } from "zod";
import { route, must } from "@/lib/api/route";

const listQuery = z.object({ include_archived: z.enum(["1", "0"]).optional() });

/** Projects I can see, with my effective role, in one query (RLS filters the rows). */
export const GET = route({ query: listQuery }, async ({ db, query }) => {
  const projects = must(await db.rpc("my_projects", { p_include_archived: query.include_archived === "1" }));
  return { projects };
});

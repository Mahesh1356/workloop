import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { filterSchema } from "@/lib/shared/analytics-filter";
import { filterArgs } from "../_lib";

const body = z.object({
  /** Whose work. Anyone may see their own; others follow the people-analytics permissions. */
  user_id: z.string().uuid(),
  group: z.enum(["sprint", "month", "year"]).default("month"),
  filter: filterSchema.default({ range: { preset: "12m" }, where: [] }),
});

/**
 * One person's work for 1:1s and reviews (WL-14): what they finished, reviewed, commented on
 * and carried over, how long their work waited on others, and reopens, by sprint, month or
 * year. No ranking. The database refuses people the viewer can't see.
 */
export const POST = route({ auth: "member", body }, async ({ db, body }) => {
  const data = must(await db.rpc("person_report", { p_user: body.user_id, p_group: body.group, ...filterArgs(body.filter) }));
  return { report: data };
});

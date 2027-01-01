import { z } from "zod";
import { route } from "@/lib/api/route";
import { wqlContext } from "@/lib/server/wql";
import { groupWql } from "@/lib/server/wql-group";
import { WQL_GROUP_VALUES, WQL_MEASURE_VALUES } from "@/lib/shared/wql/group";

/**
 * Count the tickets a WQL query finds, grouped by one field (status, assignee, label, week…),
 * measured in tickets, story points or estimated hours; split adds a second grouping for stacked charts. Used by chart widgets and AI tools.
 */
export const GET = route(
  {
    query: z.object({
      q: z.string().max(2000).default(""),
      by: z.enum(WQL_GROUP_VALUES).default("status"),
      measure: z.enum(WQL_MEASURE_VALUES).default("count"),
      /** A second grouping, for stacked charts: each row is split into parts. */
      split: z.enum(WQL_GROUP_VALUES).optional(),
    }),
  },
  async ({ db, query, user }) => groupWql(db, query.q, await wqlContext(db, user.id), query.by, query.measure, query.split),
);

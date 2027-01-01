import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { badRequest } from "@/lib/api/errors";
import type { CalendarItem } from "@/lib/shared/meetings";

const moment = z.iso.datetime({ offset: true });

/**
 * What the Calendar shows between two moments (up to two months): meetings made in Workloop and
 * meetings and out-of-office blocks from members' calendars, with who is in them. Title, details
 * and join link only for the meetings I'm in; the rest show as "Meeting".
 */
export const GET = route({ auth: "member", query: z.object({ from: moment, to: moment }) }, async ({ db, query: q }) => {
  const span = Date.parse(q.to) - Date.parse(q.from);
  if (span <= 0 || span > 62 * 24 * 3_600_000) throw badRequest("Pick a range of up to two months");
  return { items: must(await db.rpc("calendar_list", { p_from: q.from, p_to: q.to })) as unknown as CalendarItem[] };
});

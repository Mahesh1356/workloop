import { z } from "zod";
import { route, must } from "@/lib/api/route";
import type { CalendarItem } from "@/lib/shared/meetings";

/** One meeting or out-of-office block from members' calendars, with the same rules as the list. */
export const GET = route({ auth: "member", params: z.object({ id: z.uuid() }) }, async ({ db, params }) => ({
  item: must(await db.rpc("calendar_get", { p_id: params.id }), "Event not found") as unknown as CalendarItem,
}));

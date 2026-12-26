import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { ApiError, fromDbError, notFound } from "@/lib/api/errors";
import { idParam } from "../../_lib/items";
import { WORKLOG_COLS, worklogFields } from "../../_lib/worklogs";

/** WL-24: a ticket's time logs, newest day first, with the total and each person's total. */
export const GET = route({ params: idParam }, async ({ db, params }) => {
  const item = await db.from("work_items").select("id,estimate_hours").eq("id", params.id).is("deleted_at", null).maybeSingle();
  if (item.error) throw fromDbError(item.error);
  if (!item.data) throw notFound("Ticket not found");
  const logs = must(await db.from("work_logs").select(WORKLOG_COLS).eq("work_item_id", params.id).order("spent_on", { ascending: false }).order("created_at", { ascending: false }).limit(500));
  const byPerson = new Map<string, number>();
  for (const l of logs) byPerson.set(l.user_id, (byPerson.get(l.user_id) ?? 0) + l.minutes);
  return {
    items: logs,
    total_minutes: logs.reduce((n, l) => n + l.minutes, 0),
    estimate_hours: item.data.estimate_hours,
    by_person: [...byPerson].map(([user_id, minutes]) => ({ user_id, minutes })).sort((a, b) => b.minutes - a.minutes),
  };
});

/** Log time on a ticket: anyone who can edit it (project admins and members). */
export const POST = route(
  { params: idParam, body: z.object({ minutes: worklogFields.minutes, spent_on: worklogFields.spent_on.optional(), note: worklogFields.note.optional() }) },
  async ({ db, params, body, user }) => {
    const r = await db
      .from("work_logs")
      .insert({ work_item_id: params.id, user_id: user.id, minutes: body.minutes, spent_on: body.spent_on, note: body.note || null })
      .select(WORKLOG_COLS)
      .single();
    if (r.error) {
      // RLS refuses the insert when you can't edit the ticket (or it doesn't exist for you).
      if (r.error.code === "42501") throw new ApiError("forbidden", "You can't log time on this ticket");
      throw fromDbError(r.error);
    }
    return Response.json({ worklog: r.data }, { status: 201 });
  },
);

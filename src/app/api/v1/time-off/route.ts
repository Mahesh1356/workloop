import { z } from "zod";
import { NextResponse } from "next/server";
import { route, must } from "@/lib/api/route";
import { badRequest, fromDbError } from "@/lib/api/errors";

const plainDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

/** Time off between two dates (everyone's, for workspace members; guests see only their own). */
export const GET = route({ query: z.object({ from: plainDate, to: plainDate, user_id: z.uuid().optional() }) }, async ({ db, query: q }) => {
  let sel = db.from("time_off").select("id,user_id,starts_on,ends_on,note").lte("starts_on", q.to).gte("ends_on", q.from).order("starts_on").limit(2000);
  if (q.user_id) sel = sel.eq("user_id", q.user_id);
  return { time_off: must(await sel) };
});

const body = z.object({
  /** Leave out for yourself. Adding it for someone else needs "Manage people and roles". */
  user_id: z.uuid().optional(),
  starts_on: plainDate,
  ends_on: plainDate,
  note: z.string().trim().max(200).nullable().optional(),
});

/** Add time off (leave, a holiday, sick days). */
export const POST = route({ usage: "time_off_added", body }, async ({ db, body: b, user }) => {
  if (b.ends_on < b.starts_on) throw badRequest("The last day is before the first day");
  const r = await db
    .from("time_off")
    .insert({ user_id: b.user_id ?? user.id, starts_on: b.starts_on, ends_on: b.ends_on, note: b.note || null })
    .select("id,user_id,starts_on,ends_on,note")
    .single();
  if (r.error) throw fromDbError(r.error);
  return NextResponse.json({ time_off: r.data }, { status: 201 });
});

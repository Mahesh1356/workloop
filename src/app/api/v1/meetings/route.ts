import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { badRequest, conflict } from "@/lib/api/errors";
import { cancelEvent, createEvent } from "@/lib/server/calendar/providers";
import { accessToken } from "@/lib/server/calendar/store";
import { MEETING_PROVIDERS, type Meeting } from "@/lib/shared/meetings";
import { asApiError } from "../calendar/_lib";

const moment = z.iso.datetime({ offset: true });
const HOUR = 3_600_000;

/** Meetings between two moments and who is in them (workspace members). The link shows only for meetings I'm in. */
export const GET = route({ auth: "member", query: z.object({ from: moment, to: moment }) }, async ({ db, query: q }) => {
  const span = Date.parse(q.to) - Date.parse(q.from);
  if (span <= 0 || span > 62 * 24 * HOUR) throw badRequest("Pick a range of up to two months");
  return { meetings: must(await db.rpc("meeting_list", { p_from: q.from, p_to: q.to })) as unknown as Meeting[] };
});

const body = z
  .object({
    /** Made by the caller, so sending the same request twice makes one meeting. */
    id: z.uuid(),
    title: z.string().trim().min(1, "Give the meeting a title").max(200),
    description: z.string().trim().max(2000).nullable().optional(),
    starts_at: moment,
    ends_at: moment,
    provider: z.enum(MEETING_PROVIDERS),
    attendee_ids: z.array(z.uuid()).min(1, "Pick at least one person").max(50, "Pick up to 50 people"),
  })
  .strict();

/** Schedule a Google Meet or Microsoft Teams meeting from my connected account. Everyone invited is notified. */
export const POST = route({ auth: "member", body }, async ({ db, body: b, user, service }) => {
  const start = Date.parse(b.starts_at);
  const end = Date.parse(b.ends_at);
  if (end <= start || end - start > 24 * HOUR) throw badRequest("The meeting must end after it starts, within 24 hours");
  if (start < Date.now() - 10 * 60_000) throw badRequest("That time has passed. Pick a later one.");
  if (start > Date.now() + 366 * 24 * HOUR) throw badRequest("Pick a time within the next year");

  const ids = [...new Set(b.attendee_ids)].filter((id) => id !== user.id);
  if (!ids.length) throw badRequest("Pick at least one other person");
  const people = must(await db.from("profiles").select("user_id,email,display_name").in("user_id", ids).is("deactivated_at", null).neq("workspace_role", "guest"));
  if (people.length !== ids.length) throw badRequest("Some of these people can't be invited");

  const seen = (await db.rpc("meeting_get", { p_id: b.id })).data as unknown as Meeting | null;
  if (seen) {
    if (seen.organizer_id !== user.id) throw conflict("That meeting already exists");
    return { meeting: seen };
  }

  const times = { starts_at: new Date(start).toISOString(), ends_at: new Date(end).toISOString() };
  const description = b.description || null;
  let token: string;
  let made: { externalId: string; joinUrl: string };
  try {
    token = await accessToken(user.id, b.provider);
    made = await createEvent(b.provider, token, { id: b.id, title: b.title, description, ...times, attendees: people.map((p) => ({ email: p.email, name: p.display_name })) });
  } catch (e) {
    throw await asApiError(e, user.id, b.provider);
  }
  const saved = await service().rpc("meeting_create", {
    p_organizer: user.id,
    p: { id: b.id, title: b.title, description, ...times, provider: b.provider, external_id: made.externalId, join_url: made.joinUrl },
    p_attendees: ids,
  });
  if (saved.error?.code === "23505") {
    // The same request ran twice at once and the other one saved first. The provider handed both
    // the same event (same id), so keep it: cancelling here would cancel the saved meeting.
    const first = (await db.rpc("meeting_get", { p_id: b.id })).data as unknown as Meeting | null;
    if (first?.organizer_id === user.id) return { meeting: first };
    // Someone else's meeting has this id: the event just made is in my own calendar, so remove it.
    await cancelEvent(b.provider, token, made.externalId).catch((e) => console.error("[meetings] couldn't undo an event", e));
    throw conflict("That meeting already exists");
  }
  if (saved.error) {
    // Don't leave a meeting in people's calendars that Workloop doesn't know about.
    await cancelEvent(b.provider, token, made.externalId).catch((e) => console.error("[meetings] couldn't undo an event", e));
    throw saved.error;
  }
  return Response.json({ meeting: must(await db.rpc("meeting_get", { p_id: b.id })) }, { status: 201 });
});

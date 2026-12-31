import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { conflict, forbidden } from "@/lib/api/errors";
import { cancelEvent, MeetingError } from "@/lib/server/calendar/providers";
import { accessToken } from "@/lib/server/calendar/store";
import type { Meeting } from "@/lib/shared/meetings";
import { asApiError } from "../../calendar/_lib";

const params = z.object({ id: z.uuid() });

/** One meeting and who is in it (workspace members), also after it was cancelled. */
export const GET = route({ auth: "member", params }, async ({ db, params }) => ({
  meeting: must(await db.rpc("meeting_get", { p_id: params.id }), "Meeting not found") as unknown as Meeting,
}));

/** Cancel a meeting I organized, in Workloop and in Google or Outlook. Everyone invited is told. */
export const DELETE = route({ auth: "member", params }, async ({ db, params, user, service }) => {
  const m = must(await db.rpc("meeting_get", { p_id: params.id }), "Meeting not found") as unknown as Meeting;
  if (m.organizer_id !== user.id) throw forbidden("Only the organizer can cancel this meeting");
  if (m.cancelled_at) return { ok: true, provider_cancelled: true };
  if (Date.parse(m.ends_at) < Date.now()) throw conflict("This meeting is already over");
  const row = await service().from("meetings").select("external_id").eq("id", m.id).single();
  if (row.error) throw row.error;

  let provider_cancelled = true;
  try {
    await cancelEvent(m.provider, await accessToken(user.id, m.provider), row.data.external_id);
  } catch (e) {
    // The account was disconnected or its app turned off: still cancel here, and say what's left to do.
    const gone = e instanceof MeetingError && (e.reconnect || e.message.includes("isn't turned on"));
    const problem = await asApiError(e, user.id, m.provider);
    if (!gone) throw problem;
    provider_cancelled = false;
  }
  must(await service().rpc("meeting_cancel", { p_organizer: user.id, p_id: m.id }));
  return { ok: true, provider_cancelled };
});

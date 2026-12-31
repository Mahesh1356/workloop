/** Meetings (WL-57, WL-58), shared by the API and the browser. */
export const MEETING_PROVIDERS = ["google", "microsoft"] as const;
export type MeetingProvider = (typeof MEETING_PROVIDERS)[number];

export const PROVIDER_NAME: Record<MeetingProvider, string> = { google: "Google Meet", microsoft: "Microsoft Teams" };

export type Meeting = {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  provider: MeetingProvider;
  organizer_id: string;
  attendee_ids: string[];
  cancelled_at: string | null;
  /** I'm the organizer or invited. Only then are the link and description filled in. */
  in_it: boolean;
  join_url: string | null;
  description: string | null;
};

/** Everyone in the meeting, the organizer first. */
export const peopleIn = (m: Pick<Meeting, "organizer_id" | "attendee_ids">) => [m.organizer_id, ...m.attendee_ids.filter((id) => id !== m.organizer_id)];

/** Monday 00:00 of the week `d` is in, in the viewer's own time zone. */
export function weekStart(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
}

/** The same clock time some days later (safe when the clocks change). */
export function plusDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
}

/** Meetings that touch the day starting at `day`, so one that runs past midnight shows on both. */
export function meetingsOn(meetings: Meeting[], day: Date): Meeting[] {
  const from = day.getTime();
  const to = plusDays(day, 1).getTime();
  return meetings.filter((m) => new Date(m.starts_at).getTime() < to && new Date(m.ends_at).getTime() > from);
}

/** Meetings going on at `now`. */
export function meetingsNow(meetings: Meeting[], now: Date): Meeting[] {
  const t = now.getTime();
  return meetings.filter((m) => new Date(m.starts_at).getTime() <= t && new Date(m.ends_at).getTime() > t);
}

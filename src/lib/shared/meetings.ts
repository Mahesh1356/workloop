/** Meetings and the calendar (WL-57, WL-58), shared by the API and the browser. */
export const MEETING_PROVIDERS = ["google", "microsoft", "zoom"] as const;
export type MeetingProvider = (typeof MEETING_PROVIDERS)[number];
/** The providers whose calendars Workloop reads; Zoom has meetings but no calendar. */
export const CALENDAR_PROVIDERS = ["google", "microsoft"] as const;
export type CalendarProvider = (typeof CALENDAR_PROVIDERS)[number];
export const isCalendarProvider = (p: string): p is CalendarProvider => (CALENDAR_PROVIDERS as readonly string[]).includes(p);

export const PROVIDER_NAME: Record<MeetingProvider, string> = { google: "Google Meet", microsoft: "Microsoft Teams", zoom: "Zoom" };
export const CALENDAR_NAME: Record<CalendarProvider, string> = { google: "Google Calendar", microsoft: "Outlook" };

export type Video = "meet" | "teams" | "zoom" | "webex";
export const VIDEO_NAME: Record<Video, string> = { meet: "Google Meet", teams: "Microsoft Teams", zoom: "Zoom", webex: "Webex" };

/** A meeting made in Workloop. */
export type Meeting = {
  id: string;
  /** Only for the people in it; everyone else sees "Meeting". */
  title: string | null;
  starts_at: string;
  ends_at: string;
  provider: MeetingProvider;
  organizer_id: string;
  attendee_ids: string[];
  cancelled_at: string | null;
  /** I'm the organizer or invited. Only then are the title, link and description filled in. */
  in_it: boolean;
  join_url: string | null;
  description: string | null;
};

/** One thing on the Calendar: a meeting made in Workloop, or a meeting or out-of-office block from someone's calendar. */
export type CalendarItem = {
  id: string;
  source: "workloop" | "calendar";
  kind: "meeting" | "out_of_office";
  title: string | null;
  description: string | null;
  starts_at: string;
  ends_at: string;
  /** Whole days: starts_at and ends_at are midnight UTC of the first day and the day after the last. */
  all_day: boolean;
  organizer_id: string | null;
  attendee_ids: string[];
  /** People invited from outside the workspace (only the number). */
  external_guests: number;
  in_it: boolean;
  join_url: string | null;
  video: Video | null;
  /** Made in Workloop: where. */
  provider: MeetingProvider | null;
  cancelled_at: string | null;
};

/** What to call an item for someone who may not see its title. */
export const itemLabel = (i: Pick<CalendarItem, "kind" | "title">) => i.title ?? (i.kind === "out_of_office" ? "Out of office" : "Meeting");

/** Everyone in the meeting, the organizer first. */
export const peopleIn = (m: { organizer_id: string | null; attendee_ids: string[] }) =>
  m.organizer_id ? [m.organizer_id, ...m.attendee_ids.filter((id) => id !== m.organizer_id)] : m.attendee_ids;

/** Monday 00:00 of the week `d` is in, in the viewer's own time zone. */
export function weekStart(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
}

/** The same clock time some days later (safe when the clocks change). */
export function plusDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
}

/** The first day of the month `d` is in. */
export const monthStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);

/** The days a month view shows: whole weeks, Monday first, from the week of the 1st to the week of the last day. */
export function monthGrid(month: Date): Date[] {
  const first = weekStart(monthStart(month));
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const days: Date[] = [];
  for (let d = first; d <= last || days.length % 7; d = plusDays(d, 1)) days.push(d);
  return days;
}

type Timed = { starts_at: string; ends_at: string; all_day?: boolean };

/** Where an item starts and ends in the viewer's time zone. Whole-day items keep their dates. */
function span(i: Timed): [number, number] {
  if (!i.all_day) return [Date.parse(i.starts_at), Date.parse(i.ends_at)];
  const a = new Date(i.starts_at);
  const b = new Date(i.ends_at);
  return [new Date(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate()).getTime(), new Date(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate()).getTime()];
}

/** Items that touch the day starting at `day`, so one that runs past midnight shows on both. */
export function meetingsOn<T extends Timed>(items: T[], day: Date): T[] {
  const from = day.getTime();
  const to = plusDays(day, 1).getTime();
  return items.filter((i) => {
    const [a, b] = span(i);
    return a < to && b > from;
  });
}

/** Items going on at `now`. */
export function meetingsNow<T extends Timed>(items: T[], now: Date): T[] {
  const t = now.getTime();
  return items.filter((i) => {
    const [a, b] = span(i);
    return a <= t && b > t;
  });
}

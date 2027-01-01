import type { Video } from "@/lib/shared/meetings";

/**
 * Turning Google and Microsoft calendar events into what the Calendar keeps (WL-57, WL-58).
 * Only real meetings and out-of-office blocks are kept:
 *  - a meeting has someone else in it (an attendee or an organizer who isn't me) or a video link;
 *  - out of office is Google's outOfOffice event type or Outlook's "Away" (showAs oof), whole days too;
 *  - left out: other all-day events, personal blocks, focus time, working location, birthdays,
 *    Gmail's flight and hotel events, meetings I declined, and cancelled ones.
 */
export type SyncedEvent = {
  ical_uid: string;
  external_id: string;
  kind: "meeting" | "out_of_office";
  title: string | null;
  description: string | null;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  join_url: string | null;
  video: Video | null;
  organizer_email: string | null;
  /** Everyone invited but me; only used to find members, never stored. */
  attendees: { email: string; declined: boolean }[];
};

const VIDEO_HOSTS: [RegExp, Video][] = [
  [/^meet\.google\.com$/, "meet"],
  [/^teams\.(microsoft|live)\.com$/, "teams"],
  [/(^|\.)zoom\.us$/, "zoom"],
  [/(^|\.)webex\.com$/, "webex"],
];

/** The video app a link opens, or null when it isn't one we know. */
export function videoOf(url: string): Video | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return null;
    return VIDEO_HOSTS.find(([re]) => re.test(u.hostname.toLowerCase()))?.[1] ?? null;
  } catch {
    return null;
  }
}

/** The first Meet, Teams, Zoom or Webex link in some text (a location or description). */
export function findJoinLink(...texts: (string | null | undefined)[]): { url: string; video: Video } | null {
  for (const t of texts) {
    for (const m of (t ?? "").matchAll(/https:\/\/[^\s<>"'()]+/g)) {
      const url = m[0].replace(/[.,;:!?]+$/, "");
      const video = videoOf(url);
      if (video && url.length <= 2000) return { url, video };
    }
  }
  return null;
}

const link = (url: string | null | undefined, ...texts: (string | null | undefined)[]) => {
  const v = url ? videoOf(url) : null;
  return v && url!.length <= 2000 ? { url: url!, video: v } : findJoinLink(...texts);
};

/** Plain text from a description that may hold HTML (Google), cut to what the Calendar keeps. */
export function plainText(s: string | null | undefined, max = 2000): string | null {
  if (!s) return null;
  let t = s.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li)>/gi, "\n");
  // Strip tags until none are left, so "<<b>script>" can't leave a tag behind.
  for (let prev = ""; prev !== t;) {
    prev = t;
    t = t.replace(/<[^>]*>/g, "");
  }
  t = t
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return t ? t.slice(0, max) : null;
}

const title = (s: string | null | undefined) => (s?.trim() ? s.trim().slice(0, 200) : null);
const lower = (s: string | null | undefined) => (s ? s.trim().toLowerCase() : null);
/** A whole day as midnight UTC, so it keeps its date in every time zone. */
const dayUtc = (date: string) => `${date.slice(0, 10)}T00:00:00.000Z`;

export type GoogleEvent = {
  id: string;
  iCalUID?: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  eventType?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  organizer?: { email?: string; self?: boolean };
  attendees?: { email?: string; self?: boolean; resource?: boolean; responseStatus?: string }[];
  hangoutLink?: string;
  conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] };
};

export function fromGoogle(e: GoogleEvent, me: string): SyncedEvent | null {
  const self = lower(me);
  if (e.status === "cancelled" || !e.start || !e.end) return null;
  const ooo = e.eventType === "outOfOffice";
  if (!ooo && e.eventType && e.eventType !== "default") return null;
  const allDay = !e.start.dateTime;
  if (allDay && !ooo) return null;
  const guests = (e.attendees ?? []).filter((a) => a.email && !a.resource);
  const mine = guests.find((a) => a.self || lower(a.email) === self);
  if (mine?.responseStatus === "declined") return null;
  const others = guests.filter((a) => a !== mine && lower(a.email) !== self);
  const organizer = lower(e.organizer?.email);
  const video = e.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video")?.uri;
  const j = ooo ? null : link(e.hangoutLink ?? video, e.location, e.description);
  const someoneElse = others.length > 0 || (!!organizer && !e.organizer?.self && organizer !== self);
  if (!ooo && !someoneElse && !j) return null;
  const starts = allDay ? dayUtc(e.start.date!) : new Date(e.start.dateTime!).toISOString();
  const ends = allDay ? dayUtc(e.end.date ?? e.start.date!) : new Date(e.end.dateTime ?? e.start.dateTime!).toISOString();
  if (Date.parse(ends) <= Date.parse(starts)) return null;
  return {
    ical_uid: e.iCalUID || `google:${e.id}`,
    external_id: e.id,
    kind: ooo ? "out_of_office" : "meeting",
    title: title(e.summary),
    description: ooo ? null : plainText(e.description),
    starts_at: starts,
    ends_at: ends,
    all_day: allDay,
    join_url: j?.url ?? null,
    video: j?.video ?? null,
    organizer_email: organizer,
    attendees: others.map((a) => ({ email: lower(a.email)!, declined: a.responseStatus === "declined" })),
  };
}

export type MicrosoftEvent = {
  id: string;
  iCalUId?: string;
  subject?: string;
  bodyPreview?: string;
  isAllDay?: boolean;
  isCancelled?: boolean;
  showAs?: string;
  start?: { dateTime?: string };
  end?: { dateTime?: string };
  location?: { displayName?: string };
  organizer?: { emailAddress?: { address?: string } };
  responseStatus?: { response?: string };
  attendees?: { type?: string; emailAddress?: { address?: string }; status?: { response?: string } }[];
  onlineMeeting?: { joinUrl?: string } | null;
  onlineMeetingUrl?: string | null;
};

/** Graph gives times in UTC without a zone (the request asks for UTC). */
const utc = (s: string) => new Date(/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : `${s}Z`).toISOString();

export function fromMicrosoft(e: MicrosoftEvent, me: string): SyncedEvent | null {
  const self = lower(me);
  if (e.isCancelled || !e.start?.dateTime || !e.end?.dateTime) return null;
  if (e.responseStatus?.response === "declined") return null;
  const ooo = e.showAs === "oof";
  if (e.isAllDay && !ooo) return null;
  const others = (e.attendees ?? []).filter((a) => a.type !== "resource" && a.emailAddress?.address && lower(a.emailAddress.address) !== self);
  const organizer = lower(e.organizer?.emailAddress?.address);
  const j = ooo ? null : link(e.onlineMeeting?.joinUrl ?? e.onlineMeetingUrl, e.location?.displayName, e.bodyPreview);
  const someoneElse = others.length > 0 || (!!organizer && organizer !== self);
  if (!ooo && !someoneElse && !j) return null;
  const starts = e.isAllDay ? dayUtc(e.start.dateTime) : utc(e.start.dateTime);
  const ends = e.isAllDay ? dayUtc(e.end.dateTime) : utc(e.end.dateTime);
  if (Date.parse(ends) <= Date.parse(starts)) return null;
  return {
    ical_uid: e.iCalUId || `microsoft:${e.id}`,
    external_id: e.id,
    kind: ooo ? "out_of_office" : "meeting",
    title: title(e.subject),
    description: ooo ? null : plainText(e.bodyPreview),
    starts_at: starts,
    ends_at: ends,
    all_day: !!e.isAllDay,
    join_url: j?.url ?? null,
    video: j?.video ?? null,
    organizer_email: organizer,
    attendees: others.map((a) => ({ email: lower(a.emailAddress!.address)!, declined: a.status?.response === "declined" })),
  };
}

/**
 * The range kept in sync: from the Monday before the 1st of this month (so the whole month view
 * has its data) to about a month ahead.
 */
export function syncRange(now = new Date()): { from: Date; to: Date } {
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const from = new Date(first.getTime() - 7 * 86_400_000);
  const to = new Date(now.getTime() + 35 * 86_400_000);
  return { from, to };
}

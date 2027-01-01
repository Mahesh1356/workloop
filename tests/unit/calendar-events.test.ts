import { describe, expect, it } from "vitest";
import { findJoinLink, fromGoogle, fromMicrosoft, plainText, syncRange, videoOf, type GoogleEvent, type MicrosoftEvent } from "@/lib/server/calendar/events";

const ME = "ana@co.test";
const g = (o: Partial<GoogleEvent> = {}): GoogleEvent => ({
  id: "ev1",
  iCalUID: "ev1@google.com",
  summary: "Design review",
  start: { dateTime: "2027-01-05T10:00:00+05:30" },
  end: { dateTime: "2027-01-05T11:00:00+05:30" },
  organizer: { email: ME, self: true },
  attendees: [
    { email: ME, self: true, responseStatus: "accepted" },
    { email: "Ben@co.test", responseStatus: "needsAction" },
  ],
  ...o,
});
const ms = (o: Partial<MicrosoftEvent> = {}): MicrosoftEvent => ({
  id: "AAMk1",
  iCalUId: "040000008200E0",
  subject: "Planning",
  start: { dateTime: "2027-01-05T04:30:00.0000000" },
  end: { dateTime: "2027-01-05T05:30:00.0000000" },
  organizer: { emailAddress: { address: ME } },
  attendees: [{ type: "required", emailAddress: { address: "ben@co.test" }, status: { response: "accepted" } }],
  showAs: "busy",
  ...o,
});

describe("calendar sync: what is a meeting", () => {
  it("keeps a Google meeting with another person, in UTC, with the people but not me", () => {
    expect(fromGoogle(g(), ME)).toMatchObject({
      ical_uid: "ev1@google.com",
      external_id: "ev1",
      kind: "meeting",
      title: "Design review",
      starts_at: "2027-01-05T04:30:00.000Z",
      ends_at: "2027-01-05T05:30:00.000Z",
      all_day: false,
      organizer_email: ME,
      attendees: [{ email: "ben@co.test", declined: false }],
    });
  });

  it("keeps a meeting someone else invited me to, and one with only a video link", () => {
    expect(fromGoogle(g({ organizer: { email: "boss@co.test" }, attendees: [{ email: ME, self: true }] }), ME)?.kind).toBe("meeting");
    const solo = fromGoogle(g({ attendees: undefined, hangoutLink: "https://meet.google.com/abc-defg-hij" }), ME);
    expect(solo).toMatchObject({ join_url: "https://meet.google.com/abc-defg-hij", video: "meet" });
  });

  it("leaves out personal blocks, declined, cancelled, all-day and special Google event types", () => {
    expect(fromGoogle(g({ attendees: [{ email: ME, self: true }] }), ME)).toBeNull();
    expect(fromGoogle(g({ attendees: [{ email: ME, self: true, responseStatus: "declined" }, { email: "ben@co.test" }] }), ME)).toBeNull();
    expect(fromGoogle(g({ status: "cancelled" }), ME)).toBeNull();
    expect(fromGoogle(g({ start: { date: "2027-01-05" }, end: { date: "2027-01-06" } }), ME)).toBeNull();
    for (const eventType of ["focusTime", "workingLocation", "birthday", "fromGmail"]) expect(fromGoogle(g({ eventType }), ME)).toBeNull();
    // Meeting rooms don't count as people.
    expect(
      fromGoogle(
        g({
          attendees: [
            { email: ME, self: true },
            { email: "room@resource.calendar.google.com", resource: true },
          ],
        }),
        ME,
      ),
    ).toBeNull();
  });

  it("keeps Google out of office, also all day, without its description", () => {
    const ooo = fromGoogle(
      g({
        eventType: "outOfOffice",
        summary: "Vacation",
        description: "Goa",
        attendees: undefined,
        start: { date: "2027-01-05" },
        end: { date: "2027-01-08" },
      }),
      ME,
    );
    expect(ooo).toMatchObject({
      kind: "out_of_office",
      title: "Vacation",
      description: null,
      all_day: true,
      starts_at: "2027-01-05T00:00:00.000Z",
      ends_at: "2027-01-08T00:00:00.000Z",
    });
  });

  it("keeps Outlook meetings in UTC and finds the Teams link", () => {
    const e = fromMicrosoft(ms({ onlineMeeting: { joinUrl: "https://teams.microsoft.com/l/meetup-join/19%3a" } }), ME);
    expect(e).toMatchObject({
      ical_uid: "040000008200E0",
      starts_at: "2027-01-05T04:30:00.000Z",
      video: "teams",
      attendees: [{ email: "ben@co.test", declined: false }],
    });
  });

  it("leaves out Outlook events I declined, cancelled ones, all-day ones and personal blocks; keeps Away as out of office", () => {
    expect(fromMicrosoft(ms({ responseStatus: { response: "declined" } }), ME)).toBeNull();
    expect(fromMicrosoft(ms({ isCancelled: true }), ME)).toBeNull();
    expect(fromMicrosoft(ms({ isAllDay: true, start: { dateTime: "2027-01-05T00:00:00" }, end: { dateTime: "2027-01-06T00:00:00" } }), ME)).toBeNull();
    expect(fromMicrosoft(ms({ attendees: [] }), ME)).toBeNull();
    const away = fromMicrosoft(
      ms({ showAs: "oof", isAllDay: true, attendees: [], start: { dateTime: "2027-01-05T00:00:00" }, end: { dateTime: "2027-01-07T00:00:00" } }),
      ME,
    );
    expect(away).toMatchObject({ kind: "out_of_office", all_day: true, starts_at: "2027-01-05T00:00:00.000Z", ends_at: "2027-01-07T00:00:00.000Z" });
  });

  it("marks invited people who declined, so they aren't shown in it", () => {
    const e = fromMicrosoft(
      ms({ attendees: [{ emailAddress: { address: "ben@co.test" }, status: { response: "declined" } }, { emailAddress: { address: "cleo@co.test" } }] }),
      ME,
    );
    expect(e?.attendees).toEqual([
      { email: "ben@co.test", declined: true },
      { email: "cleo@co.test", declined: false },
    ]);
  });
});

describe("calendar sync: join links", () => {
  it("knows Meet, Teams, Zoom and Webex links, and only over https", () => {
    expect(videoOf("https://meet.google.com/abc-defg-hij")).toBe("meet");
    expect(videoOf("https://teams.microsoft.com/l/meetup-join/1")).toBe("teams");
    expect(videoOf("https://teams.live.com/meet/123")).toBe("teams");
    expect(videoOf("https://us02web.zoom.us/j/123?pwd=x")).toBe("zoom");
    expect(videoOf("https://acme.webex.com/meet/ana")).toBe("webex");
    expect(videoOf("http://zoom.us/j/1")).toBeNull();
    expect(videoOf("https://zoom.us.evil.test/j/1")).toBeNull();
    expect(videoOf("https://example.com")).toBeNull();
  });

  it("finds the link in a location or description and trims trailing punctuation", () => {
    expect(findJoinLink("Room 4", "Join here: https://acme.zoom.us/j/99887766. Thanks")).toEqual({ url: "https://acme.zoom.us/j/99887766", video: "zoom" });
    expect(findJoinLink("see https://example.com first")).toBeNull();
    expect(fromGoogle(g({ attendees: undefined, organizer: { email: ME, self: true }, location: "https://acme.zoom.us/j/1" }), ME)?.video).toBe("zoom");
  });

  it("turns HTML descriptions into plain text", () => {
    expect(plainText("<p>Agenda</p><ul><li>One &amp; two</li></ul><br>Bye")).toBe("Agenda\nOne & two\n\nBye");
    expect(plainText("<<b>script>x")).toBe("script>x");
    expect(plainText("   ")).toBeNull();
    expect(plainText("x".repeat(3000))).toHaveLength(2000);
  });
});

describe("calendar sync: range", () => {
  it("covers the whole month view and about a month ahead", () => {
    const { from, to } = syncRange(new Date("2027-01-15T12:00:00Z"));
    expect(from.toISOString()).toBe("2026-12-25T00:00:00.000Z");
    expect(to.toISOString()).toBe("2027-02-19T12:00:00.000Z");
  });
});

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { del, get, post, qs } from "@/lib/client/api";
import type { CalendarItem, Meeting, MeetingProvider } from "@/lib/shared/meetings";

export type ProviderState = {
  provider: MeetingProvider;
  available: boolean;
  connected: { email: string; expired: boolean; can_read: boolean } | null;
  /** How my meetings get on the Calendar: the company's access, my own connection, or not yet. */
  calendar: "org" | "personal" | null;
  synced_at: string | null;
  sync_error: string | null;
};

const keys = { state: ["calendar"] as const, meetings: ["meetings"] as const, items: ["calendar-items"] as const };

/** Which providers are on, and my connected accounts. */
export function useCalendarState() {
  return useQuery({ queryKey: keys.state, queryFn: ({ signal }) => get<{ providers: ProviderState[] }>("/calendar", signal).then((r) => r.providers) });
}

export function useMeetings(from: Date, to: Date) {
  const range = { from: from.toISOString(), to: to.toISOString() };
  return useQuery({
    queryKey: [...keys.meetings, "list", range],
    queryFn: ({ signal }) => get<{ meetings: Meeting[] }>(`/meetings${qs(range)}`, signal).then((r) => r.meetings),
    refetchInterval: 60_000,
    placeholderData: (prev) => prev,
  });
}

/** Everything on the Calendar between two moments. Refreshes every minute, so synced changes show soon. */
export function useCalendarItems(from: Date, to: Date) {
  const range = { from: from.toISOString(), to: to.toISOString() };
  return useQuery({
    queryKey: [...keys.items, "list", range],
    queryFn: ({ signal }) => get<{ items: CalendarItem[] }>(`/calendar/events${qs(range)}`, signal).then((r) => r.items),
    refetchInterval: 60_000,
    placeholderData: (prev) => prev,
  });
}

/** One synced meeting or out-of-office block. */
export function useCalendarItem(id: string | null) {
  return useQuery({
    queryKey: [...keys.items, "one", id],
    queryFn: ({ signal }) => get<{ item: CalendarItem }>(`/calendar/events/${encodeURIComponent(id!)}`, signal).then((r) => r.item),
    enabled: !!id,
  });
}

export function useMeeting(id: string | null) {
  return useQuery({
    queryKey: [...keys.meetings, "one", id],
    queryFn: ({ signal }) => get<{ meeting: Meeting }>(`/meetings/${encodeURIComponent(id!)}`, signal).then((r) => r.meeting),
    enabled: !!id,
  });
}

export type NewMeeting = { id: string; title: string; description: string | null; starts_at: string; ends_at: string; provider: MeetingProvider; attendee_ids: string[] };

export function useCreateMeeting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: NewMeeting) => post<{ meeting: Meeting }>("/meetings", b).then((r) => r.meeting),
    // A refused sign-in also changes what "connected" shows.
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: keys.meetings }), qc.invalidateQueries({ queryKey: keys.items }), qc.invalidateQueries({ queryKey: keys.state })]),
  });
}

export function useCancelMeeting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del<{ ok: true; provider_cancelled: boolean }>(`/meetings/${id}`),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: keys.meetings }), qc.invalidateQueries({ queryKey: keys.items })]),
  });
}

export function useDisconnect() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: MeetingProvider) => del(`/calendar/connections/${p}`),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: keys.state }), qc.invalidateQueries({ queryKey: keys.items })]),
  });
}

/** Leaves the app for Google's, Microsoft's or Zoom's own sign-in page; they send people back to /calendar. */
export const connectUrl = (p: MeetingProvider) => `/api/v1/calendar/connect/${p}`;

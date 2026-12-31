"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { del, get, post, qs } from "@/lib/client/api";
import type { Meeting, MeetingProvider } from "@/lib/shared/meetings";

export type ProviderState = { provider: MeetingProvider; available: boolean; connected: { email: string; expired: boolean } | null };

const keys = { state: ["calendar"] as const, meetings: ["meetings"] as const };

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
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: keys.meetings }), qc.invalidateQueries({ queryKey: keys.state })]),
  });
}

export function useCancelMeeting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del<{ ok: true; provider_cancelled: boolean }>(`/meetings/${id}`),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.meetings }),
  });
}

export function useDisconnect() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: MeetingProvider) => del(`/calendar/connections/${p}`),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.state }),
  });
}

/** Leaves the app for Google's or Microsoft's own sign-in page; they send people back to /calendar. */
export const connectUrl = (p: MeetingProvider) => `/api/v1/calendar/connect/${p}`;

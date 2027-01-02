"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { errorText } from "@/lib/client/action-toast";
import { del, get, patch, post } from "@/lib/client/api";

export type ChannelKind = "slack" | "teams" | "discord" | "google_chat" | "webhook";
export type Scope = { project?: string; space?: string };
export type Channel = {
  id: string;
  project_id: string | null;
  space_id: string | null;
  kind: ChannelKind;
  name: string;
  url_hint: string;
  events: string[];
  enabled: boolean;
  last_status: "ok" | "failing" | null;
  last_delivery_at: string | null;
  consecutive_failures: number;
  version: number;
};
export type EventDef = { key: string; label: string };
export type ChannelsResponse = { can_manage: boolean; events: EventDef[]; channels: Channel[] };
export type Delivery = {
  id: string;
  event: string;
  status: "pending" | "sending" | "sent" | "failed" | "dead";
  attempts: number;
  response_status: number | null;
  last_error: string | null;
  next_attempt_at: string;
  created_at: string;
  sent_at: string | null;
};

export const KIND_NAME: Record<ChannelKind, string> = {
  slack: "Slack",
  teams: "Microsoft Teams",
  discord: "Discord",
  google_chat: "Google Chat",
  webhook: "Webhook",
};

const qs = (s: Scope) => (s.project ? `project=${encodeURIComponent(s.project)}` : `space=${encodeURIComponent(s.space ?? "")}`);
export const ck = {
  list: (s: Scope) => ["channels", s.project ?? "", s.space ?? ""] as const,
  deliveries: (id: string) => ["channel-deliveries", id] as const,
};

export function useChannels(scope: Scope) {
  return useQuery({
    queryKey: ck.list(scope),
    queryFn: ({ signal }) => get<ChannelsResponse>(`/channels?${qs(scope)}`, signal),
    refetchInterval: 30_000,
  });
}

export function useCreateChannel(scope: Scope) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { kind: ChannelKind; name: string; url: string; events: string[] }) =>
      post<{ channel: Channel; signing_secret: string | null }>(`/channels`, { ...scope, ...b }),
    onSuccess: (r) => {
      toast.success(`${KIND_NAME[r.channel.kind]} channel added`);
      return qc.invalidateQueries({ queryKey: ck.list(scope) });
    },
    onError: (e: Error) => toast.error(errorText(e, "Couldn't add the channel")),
  });
}

export function useUpdateChannel(scope: Scope) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ c, patch: p }: { c: Channel; patch: { name?: string; events?: string[]; enabled?: boolean; url?: string } }) =>
      patch<{ channel: Channel }>(`/channels/${c.id}`, { version: c.version, ...p }),
    onSettled: () => qc.invalidateQueries({ queryKey: ck.list(scope) }),
    onSuccess: (_r, v) => toast.success(v.patch.enabled === undefined ? "Channel saved" : v.patch.enabled ? "Notifications turned on" : "Notifications paused"),
    onError: (e: Error & { code?: string }) =>
      toast.error(e.code === "version_conflict" ? "This channel changed meanwhile. Try again." : errorText(e, "Couldn't save the channel")),
  });
}

export function useDeleteChannel(scope: Scope) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/channels/${id}`),
    onSuccess: () => {
      toast.success("Channel removed");
      return qc.invalidateQueries({ queryKey: ck.list(scope) });
    },
    onError: (e: Error) => toast.error(errorText(e, "Couldn't remove the channel")),
  });
}

export function useTestChannel(scope: Scope) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => post<{ ok: true; status: number }>(`/channels/${id}/test`),
    onSuccess: () => toast.success("Test message sent. Check the channel."),
    onError: (e: Error) => toast.error(errorText(e, "The test message didn't go through")),
    onSettled: () => qc.invalidateQueries({ queryKey: ck.list(scope) }),
  });
}

export function useRotateChannelSecret() {
  return useMutation({
    mutationFn: (id: string) => post<{ signing_secret: string }>(`/channels/${id}/secret`),
    meta: { busy: "Making a new signing secret…" },
    onSuccess: () => toast.success("New signing secret made"),
    onError: (e: Error) => toast.error(errorText(e, "Couldn't make a new secret")),
  });
}

export function useDeliveries(id: string | null) {
  return useQuery({
    queryKey: ck.deliveries(id ?? ""),
    queryFn: ({ signal }) => get<{ deliveries: Delivery[] }>(`/channels/${id}/deliveries`, signal),
    enabled: !!id,
    refetchInterval: 5_000,
  });
}

export function useRetryDelivery(channelId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (deliveryId: string) => post(`/channels/${channelId}/deliveries/${deliveryId}/retry`),
    onSuccess: () => toast.success("Sending again"),
    onError: (e: Error) => toast.error(errorText(e, "Couldn't send it again")),
    onSettled: () => qc.invalidateQueries({ queryKey: ck.deliveries(channelId) }),
  });
}

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { errorText } from "@/lib/client/action-toast";
import { get, patch } from "@/lib/client/api";
import { normalizePrefs, type NotificationKind, type NotificationPrefs } from "@/lib/shared/notification-prefs";
import { setProfileSounds } from "@/components/feedback/sounds";

export const notifKeys = {
  prefs: ["notification-prefs"] as const,
  push: ["push-subscriptions"] as const,
};

export type PushInfo = {
  configured: boolean;
  publicKey: string | null;
  subscriptions: { id: string; endpoint: string; user_agent: string | null; created_at: string; last_used_at: string | null }[];
};

export function useNotificationPrefs() {
  return useQuery({
    queryKey: notifKeys.prefs,
    queryFn: ({ signal }) => get<{ prefs: NotificationPrefs }>("/notifications/prefs", signal).then((r) => normalizePrefs(r.prefs)),
    // Whatever is cached (an older shape after an update, or one set by the live
    // connection) is read through the same normalizer, so new fields are always there.
    select: normalizePrefs,
    staleTime: 5 * 60_000,
  });
}

export type PrefsPatch = {
  sounds?: boolean;
  kinds?: Partial<Record<NotificationKind, boolean>>;
  email?: boolean;
  email_kinds?: Partial<Record<NotificationKind, boolean>>;
  weekly?: boolean;
  due_reminder?: { on?: boolean; days?: number };
};

export function useSaveNotificationPrefs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: PrefsPatch) => patch<{ prefs: NotificationPrefs }>("/notifications/prefs", body),
    onMutate: async (body) => {
      await qc.cancelQueries({ queryKey: notifKeys.prefs });
      const cached = qc.getQueryData<NotificationPrefs>(notifKeys.prefs);
      const prev = cached ? normalizePrefs(cached) : undefined;
      if (prev) {
        const next: NotificationPrefs = {
          sounds: body.sounds ?? prev.sounds,
          kinds: { ...prev.kinds, ...body.kinds },
          email: body.email ?? prev.email,
          emailKinds: { ...prev.emailKinds, ...body.email_kinds },
          weekly: body.weekly ?? prev.weekly,
          dueReminder: { ...prev.dueReminder, ...body.due_reminder },
        };
        qc.setQueryData(notifKeys.prefs, next);
        setProfileSounds(next.sounds);
      }
      return { prev };
    },
    onError: (e, _b, ctx) => {
      if (ctx?.prev) {
        qc.setQueryData(notifKeys.prefs, ctx.prev);
        setProfileSounds(ctx.prev.sounds);
      }
      toast.error(errorText(e, "Couldn't save notification settings"));
    },
    onSuccess: (r) => {
      const p = normalizePrefs(r.prefs);
      qc.setQueryData(notifKeys.prefs, p);
      setProfileSounds(p.sounds);
      toast.success("Notification settings saved", { id: "notification-prefs" });
    },
  });
}

export function usePushInfo() {
  return useQuery({
    queryKey: notifKeys.push,
    queryFn: ({ signal }) => get<PushInfo>("/push/subscriptions", signal),
    staleTime: 60_000,
  });
}

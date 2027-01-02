"use client";

import { flowActor } from "@/components/items/notifications";

/**
 * Live notifications for the signed-in person.
 *
 * The browser never reads tables: our API hands out a 10-minute token that can
 * only join the private Realtime topic "user:<id>", where a database trigger
 * broadcasts each new notification. On a message we refresh the unread count
 * and inbox, show a toast and play a soft chime. If Realtime can't connect we
 * poll /api/v1/me every 30 seconds while the tab is visible.
 */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { get, post } from "@/lib/client/api";
import { useMe } from "@/lib/client/hooks";
import { useItemSheet } from "@/components/items/item-sheet";
import { playSound, primeAudio, setProfileSounds } from "@/components/feedback/sounds";
import { notificationHeadline, notificationUrl, normalizePrefs, wantsKind, type NotificationPrefs } from "@/lib/shared/notification-prefs";
import { notifKeys } from "./hooks";

export type LiveStatus = "connecting" | "live" | "polling";
export type LiveNotification = {
  id: string;
  kind: string;
  title: string;
  entity_type: string;
  entity_id: string;
  created_at: string;
  actor_name?: string | null;
  actor_label?: string | null;
  actor_detail?: string | null;
  project_key?: string | null;
  item_number?: number | null;
  doc_space_id?: string | null;
  changes?: string[] | null;
};

type TokenRes = { token: string; expiresAt: string; topic: string; supabaseUrl: string; publishableKey: string; prefs: NotificationPrefs };

const LiveCtx = createContext<{ status: LiveStatus }>({ status: "connecting" });
export const useLiveStatus = () => useContext(LiveCtx).status;

const RENEW_MS = 8 * 60_000;
const POLL_MS = 30_000;

export function NotificationsLive({ children }: { children: ReactNode }) {
  const { data: me } = useMe();
  const userId = me?.user.user_id;
  const qc = useQueryClient();
  const router = useRouter();
  const sheet = useItemSheet();
  const [status, setStatus] = useState<LiveStatus>("connecting");
  const prefsRef = useRef<NotificationPrefs>(normalizePrefs({}));
  const seen = useRef(new Set<string>());

  // Keep the latest helpers in a ref so the long-lived subscription never goes stale.
  const handlers = useRef<{ open: (n: LiveNotification) => void; openUrl: (url: string) => void; refresh: () => void }>({
    open: () => {},
    openUrl: () => {},
    refresh: () => {},
  });
  useEffect(() => {
    handlers.current.refresh = () => {
      void qc.invalidateQueries({ queryKey: ["me"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    };
    handlers.current.open = (n: LiveNotification) => {
      if (n.entity_type === "work_item" && n.project_key && n.item_number) sheet.open(n.project_key, n.item_number);
      else router.push(notificationUrl(n));
    };
    handlers.current.openUrl = (url: string) => {
      const m = url.match(/^\/p\/([A-Z0-9]+)\/items\/(\d+)$/);
      if (m) sheet.open(m[1]!, Number(m[2]));
      else router.push(url);
    };
  });

  useEffect(() => primeAudio(), []);

  // Show one notification (toast + sound), once per id.
  const present = useRef((n: LiveNotification) => {
    if (seen.current.has(n.id)) return;
    seen.current.add(n.id);
    if (seen.current.size > 300) seen.current = new Set([...seen.current].slice(-100));
    const prefs = qc.getQueryData<NotificationPrefs>(notifKeys.prefs) ?? prefsRef.current;
    if (!wantsKind(prefs, n.kind)) return;
    if (document.visibilityState !== "visible") return; // browser push covers hidden tabs
    const actor = n.actor_label === "automation" ? flowActor(n.actor_detail) : n.actor_name;
    toast(notificationHeadline(n.kind, actor, n.changes), {
      id: `notif-${n.id}`,
      description: n.title,
      action: { label: "Open", onClick: () => handlers.current.open(n) },
      duration: 6000,
    });
    playSound("notify");
  });

  /* ---------------------------------------------------------------- realtime */
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    let client: SupabaseClient | null = null;
    let channel: RealtimeChannel | null = null;
    let renew: ReturnType<typeof setTimeout> | undefined;

    const fetchToken = () => post<TokenRes>("/notifications/live-token");
    const applyPrefs = (p: NotificationPrefs) => {
      prefsRef.current = normalizePrefs(p);
      setProfileSounds(prefsRef.current.sounds);
      qc.setQueryData(notifKeys.prefs, prefsRef.current);
    };
    const scheduleRenew = () => {
      renew = setTimeout(async () => {
        try {
          const t = await fetchToken();
          if (cancelled || !client) return;
          applyPrefs(t.prefs);
          await client.realtime.setAuth(t.token);
          scheduleRenew();
        } catch {
          if (!cancelled) setStatus("polling");
        }
      }, RENEW_MS);
    };

    (async () => {
      try {
        const t = await fetchToken();
        if (cancelled) return;
        applyPrefs(t.prefs);
        const { createClient } = await import("@supabase/supabase-js");
        if (cancelled) return;
        client = createClient(t.supabaseUrl, t.publishableKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });
        await client.realtime.setAuth(t.token);
        channel = client
          .channel(t.topic, { config: { private: true } })
          .on("broadcast", { event: "notification" }, ({ payload }) => {
            handlers.current.refresh();
            present.current(payload as LiveNotification);
          })
          .subscribe((s) => {
            if (cancelled) return;
            if (s === "SUBSCRIBED") setStatus("live");
            else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED") setStatus("polling");
          });
        scheduleRenew();
      } catch {
        if (!cancelled) setStatus("polling");
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(renew);
      if (client && channel) void client.removeChannel(channel);
      void client?.realtime.disconnect();
    };
  }, [userId, qc]);

  /* ---------------------------------------------------------------- fallback polling */
  useEffect(() => {
    if (status !== "polling") return;
    const tick = () => {
      if (document.visibilityState === "visible") void qc.invalidateQueries({ queryKey: ["me"] });
    };
    const id = setInterval(tick, POLL_MS);
    return () => clearInterval(id);
  }, [status, qc]);

  // While polling, a higher unread count means something new arrived: fetch it and show it.
  const unread = me?.unreadNotifications;
  const lastUnread = useRef<number | undefined>(undefined);
  useEffect(() => {
    const prev = lastUnread.current;
    lastUnread.current = unread;
    if (status === "live" || prev === undefined || unread === undefined || unread <= prev) return;
    void qc.invalidateQueries({ queryKey: ["notifications"] });
    void get<{ notifications: LiveNotification[] }>("/notifications?limit=1&unread=1")
      .then((r) => {
        const n = r.notifications[0];
        if (n && Date.now() - new Date(n.created_at).getTime() < 5 * 60_000) present.current(n);
      })
      .catch(() => {}); // best-effort toast for a new notification; the unread count/polling already updated
  }, [unread, status, qc]);

  /* ---------------------------------------------------------------- tab + service worker */
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void qc.invalidateQueries({ queryKey: ["me"] });
    };
    document.addEventListener("visibilitychange", onVisible);
    const sw = typeof navigator !== "undefined" ? navigator.serviceWorker : undefined;
    const onMessage = (e: MessageEvent) => {
      const d = e.data as { type?: string; url?: string } | null;
      if (d?.type === "workloop:push") handlers.current.refresh();
      if (d?.type === "workloop:open" && typeof d.url === "string") {
        try {
          const u = new URL(d.url, window.location.origin);
          if (u.origin === window.location.origin) handlers.current.openUrl(u.pathname + u.search);
        } catch {
          /* ignore */
        }
      }
    };
    sw?.addEventListener("message", onMessage);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      sw?.removeEventListener("message", onMessage);
    };
  }, [qc]);

  return <LiveCtx.Provider value={{ status }}>{children}</LiveCtx.Provider>;
}

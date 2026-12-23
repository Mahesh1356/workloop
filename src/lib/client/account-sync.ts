"use client";

import { useEffect, useRef } from "react";
import { clearCache } from "./query";

/**
 * Keeps every open tab on the same account. The session cookie is shared by all tabs, so
 * when someone signs in as another person in one tab (for example by accepting an invite),
 * or signs out, the other tabs would otherwise keep showing the old person's pages until
 * they reload. Tabs tell each other on a BroadcastChannel (with a localStorage fallback),
 * and each tab also checks who is signed in when it comes back into view.
 */
const CHANNEL = "workloop-account";
const STORAGE_KEY = "workloop:account-event";
const OWNER_KEY = "workloop:cache-owner";

type AccountEvent = { kind: "signed-in" | "signed-out"; userId: string | null; tab: string; at: number };

const tabId = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random());

/** Tell the other tabs that this tab signed in or out. Call before navigating away. */
export function announceAccount(kind: AccountEvent["kind"], userId: string | null = null) {
  if (typeof window === "undefined") return;
  const msg: AccountEvent = { kind, userId, tab: tabId, at: Date.now() };
  try {
    const ch = new BroadcastChannel(CHANNEL);
    ch.postMessage(msg);
    ch.close();
  } catch {
    /* older browsers: the storage event below still reaches other tabs */
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(msg));
  } catch {
    /* storage full or blocked */
  }
}

/**
 * Before a sign-in finishes: drop the cached pages of whoever used this browser before,
 * so the next person never sees them, even for a moment.
 */
export async function prepareForNewAccount() {
  await clearCache().catch(() => {});
  try {
    localStorage.removeItem(OWNER_KEY);
  } catch {
    /* ignore */
  }
}

async function reloadClean() {
  await clearCache().catch(() => {});
  window.location.reload();
}

/** Who is signed in according to the server right now (null when no one is). */
async function whoIsSignedIn(): Promise<string | null | undefined> {
  try {
    const res = await fetch("/api/v1/me", { credentials: "same-origin", cache: "no-store" });
    if (res.status === 401) return null;
    if (!res.ok) return undefined; // can't tell (offline, server error): leave the tab alone
    const body = (await res.json()) as { user?: { user_id?: string } };
    return body.user?.user_id ?? undefined;
  } catch {
    return undefined;
  }
}

/** Run in signed-in shells. Reloads this tab (with a clean cache) when the account changes elsewhere. */
export function useAccountSync(currentUserId: string | undefined) {
  const current = useRef(currentUserId);
  useEffect(() => {
    current.current = currentUserId;
  }, [currentUserId]);

  // The cached pages belong to one person: if they were someone else's, start clean.
  useEffect(() => {
    if (!currentUserId) return;
    let owner: string | null = null;
    try {
      owner = localStorage.getItem(OWNER_KEY);
      localStorage.setItem(OWNER_KEY, currentUserId);
    } catch {
      return;
    }
    if (owner && owner !== currentUserId) void reloadClean();
  }, [currentUserId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let reloading = false;
    const onEvent = (m: AccountEvent | null) => {
      if (!m || m.tab === tabId || reloading || !current.current) return;
      if (m.kind === "signed-out" || (m.userId && m.userId !== current.current) || (m.kind === "signed-in" && !m.userId)) {
        reloading = true;
        void reloadClean();
      }
    };
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(CHANNEL);
      ch.onmessage = (e) => onEvent(e.data as AccountEvent);
    } catch {
      ch = null;
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue || ch) return; // BroadcastChannel already covers it
      try {
        onEvent(JSON.parse(e.newValue));
      } catch {
        /* ignore */
      }
    };
    // A tab that was in the background may have missed the message: check when it's shown again.
    const onVisible = async () => {
      if (document.visibilityState !== "visible" || reloading || !current.current) return;
      const who = await whoIsSignedIn();
      if (who === undefined || who === current.current) return;
      reloading = true;
      void reloadClean();
    };
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      ch?.close();
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, []);
}

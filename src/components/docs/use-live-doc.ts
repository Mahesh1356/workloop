"use client";
// One open page: a Y.Doc kept in IndexedDB (offline), synced live through a
// DocTransport, and autosaved to /api/v1/docs/:id/save a few seconds after
// typing stops and when the page is hidden.
import { useEffect, useMemo, useRef, useState } from "react";
import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { IndexeddbPersistence } from "y-indexeddb";
import { yXmlFragmentToProsemirrorJSON } from "@tiptap/y-tiptap";
import { api, ApiClientError } from "@/lib/client/api";
import { REMOTE_ORIGIN, type DocTransport, type LiveStatusInfo } from "@/lib/client/live/transport";
import { SupabaseTransport } from "@/lib/client/live/supabase-transport";
import { YDOC_FIELD } from "./doc-schema";
import { fetchLiveToken } from "./hooks";
import type { SaveResponse } from "./types";

export type SaveState = "saved" | "saving" | "unsaved" | "offline" | "error" | "readonly";

const SERVER_ORIGIN = Symbol("wl-server");
const SAVE_DEBOUNCE_MS = 2500;
const SAVE_MAX_WAIT_MS = 12_000;

const enc = (u: Uint8Array) => {
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};
const dec = (s: string) => {
  const b = atob(s);
  const u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return u;
};

const USER_COLORS = ["#2563eb", "#7c3aed", "#db2777", "#ea580c", "#16a34a", "#0891b2", "#ca8a04", "#4f46e5"];
export function userColor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return USER_COLORS[h % USER_COLORS.length]!;
}

export type LiveUser = { id: string; name: string; color: string; avatar_path?: string | null };

type Opts = {
  docId: string;
  /** base64 Yjs state from GET /docs/:id (null for a new page). */
  serverState: string | null;
  canEdit: boolean;
  user: LiveUser | null;
  /** Called after each successful save (e.g. to refresh "last edited"). */
  onSaved?: (r: SaveResponse) => void;
  /** Called when someone else changes the title live. */
  onRemoteTitle?: (title: string) => void;
  /** Called when a save is refused because edit access is gone. */
  onReadOnly?: () => void;
};

/**
 * Returns a ready Y.Doc + Awareness for the editor, the live status and the
 * save state. Everything is torn down when the doc id changes.
 */
export function useLiveDoc({ docId, serverState, canEdit, user, onSaved, onRemoteTitle, onReadOnly }: Opts) {
  // A fresh Y.Doc per mount (created in the effect, so React's dev double-mount gets a clean one).
  const [session, setSession] = useState<{ ydoc: Y.Doc; awareness: Awareness } | null>(null);
  const sessionRef = useRef<{ ydoc: Y.Doc; awareness: Awareness } | null>(null);
  const ready = !!session;
  const [live, setLive] = useState<LiveStatusInfo>({ status: canEdit ? "connecting" : "disabled", peers: 0 });
  const [saveState, setSaveState] = useState<SaveState>(canEdit ? "saved" : "readonly");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const cb = useRef({ onSaved, onRemoteTitle, onReadOnly });
  useEffect(() => {
    cb.current = { onSaved, onRemoteTitle, onReadOnly };
  });

  const serverSV = useRef<Uint8Array>(new Uint8Array([0]));
  const dirty = useRef(false);
  const saving = useRef<Promise<void> | null>(null);
  const timers = useRef<{ debounce?: ReturnType<typeof setTimeout>; maxWait?: ReturnType<typeof setTimeout> }>({});
  const titleRef = useRef<string | null>(null);
  const canEditRef = useRef(canEdit);
  useEffect(() => {
    canEditRef.current = canEdit;
  }, [canEdit]);

  // The latest server state is applied whenever it arrives (merging is safe).
  const initialState = useRef(serverState);
  useEffect(() => {
    if (!serverState || !session) return;
    try {
      const s = dec(serverState);
      Y.applyUpdate(session.ydoc, s, SERVER_ORIGIN);
      serverSV.current = Y.encodeStateVectorFromUpdate(s);
    } catch {
      /* ignore */
    }
  }, [serverState, session]);

  // --- save -----------------------------------------------------------------
  const doSave = useMemo(() => {
    const body = (ydoc: Y.Doc) => {
      const update = Y.encodeStateAsUpdate(ydoc, serverSV.current);
      const content = yXmlFragmentToProsemirrorJSON(ydoc.getXmlFragment(YDOC_FIELD));
      return {
        update: enc(update),
        state_vector: enc(Y.encodeStateVector(ydoc)),
        content: { type: "doc", content: content.content ?? [] },
        ...(titleRef.current ? { title: titleRef.current } : {}),
      };
    };
    const run = async (opts: { keepalive?: boolean } = {}) => {
      const ydoc = sessionRef.current?.ydoc;
      if (!ydoc || !canEditRef.current || !dirty.current) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setSaveState("offline");
        return;
      }
      if (saving.current) {
        await saving.current;
        if (!dirty.current) return;
      }
      clearTimeout(timers.current.debounce);
      clearTimeout(timers.current.maxWait);
      timers.current = {};
      dirty.current = false;
      const b = body(ydoc);
      setSaveState("saving");
      const p = (async () => {
        try {
          let res: SaveResponse;
          const json = JSON.stringify(b);
          if (opts.keepalive && json.length < 60_000) {
            const r = await fetch(`/api/v1/docs/${docId}/save`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: json,
              keepalive: true,
              credentials: "same-origin",
            });
            if (!r.ok) throw new ApiClientError(r.status, "save_failed", "Couldn't save");
            res = (await r.json()) as SaveResponse;
          } else {
            res = await api<SaveResponse>(`/docs/${docId}/save`, { method: "POST", body: b, quiet: true });
          }
          serverSV.current = dec(res.state_vector);
          if (res.missing) Y.applyUpdate(ydoc, dec(res.missing), SERVER_ORIGIN);
          if (b.title && titleRef.current === b.title) titleRef.current = null;
          setLastSavedAt(res.updated_at);
          setSaveState(dirty.current ? "unsaved" : "saved");
          cb.current.onSaved?.(res);
        } catch (e) {
          dirty.current = true;
          if (e instanceof ApiClientError && e.code === "offline") setSaveState("offline");
          else if (e instanceof ApiClientError && (e.status === 403 || e.status === 404)) {
            setSaveState("readonly");
            canEditRef.current = false;
            cb.current.onReadOnly?.();
          } else {
            setSaveState("error");
            timers.current.debounce = setTimeout(() => void run(), 10_000);
          }
        }
      })();
      saving.current = p;
      await p;
      saving.current = null;
    };
    return run;
  }, [docId]);

  const schedule = useMemo(
    () => () => {
      dirty.current = true;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setSaveState("offline");
        return;
      }
      setSaveState((s) => (s === "saving" ? s : "unsaved"));
      clearTimeout(timers.current.debounce);
      timers.current.debounce = setTimeout(() => void doSave(), SAVE_DEBOUNCE_MS);
      if (!timers.current.maxWait) timers.current.maxWait = setTimeout(() => void doSave(), SAVE_MAX_WAIT_MS);
    },
    [doSave],
  );

  // --- load from IndexedDB + server, then connect ----------------------------
  useEffect(() => {
    let cancelled = false;
    const ydoc = new Y.Doc();
    const awareness = new Awareness(ydoc);
    let idb: IndexeddbPersistence | null = null;
    let transport: DocTransport | null = null;
    let listening = false;
    let offStatus: (() => void) | null = null;

    const onUpdate = (_u: Uint8Array, origin: unknown) => {
      if (origin === SERVER_ORIGIN || origin === REMOTE_ORIGIN || origin === idb) return;
      if (canEditRef.current) schedule();
    };

    const meta = ydoc.getMap<string>("meta");
    const onMeta = (e: Y.YMapEvent<string>, tr: Y.Transaction) => {
      if (tr.origin === REMOTE_ORIGIN && e.keysChanged.has("title")) {
        const t = meta.get("title");
        if (typeof t === "string") cb.current.onRemoteTitle?.(t);
      }
    };

    (async () => {
      try {
        idb = new IndexeddbPersistence(`wl-doc:${docId}`, ydoc);
        await Promise.race([idb.whenSynced, new Promise((r) => setTimeout(r, 1500))]);
      } catch {
        idb = null;
      }
      if (cancelled) return;
      const s = initialState.current;
      if (s) {
        try {
          const state = dec(s);
          // Did this device keep edits the server doesn't have (made offline)?
          const local = Y.encodeStateVector(ydoc);
          Y.applyUpdate(ydoc, state, SERVER_ORIGIN);
          serverSV.current = Y.encodeStateVectorFromUpdate(state);
          const localMap = Y.decodeStateVector(local);
          const serverMap = Y.decodeStateVector(serverSV.current);
          for (const [client, clock] of localMap) if ((serverMap.get(client) ?? 0) < clock) dirty.current = true;
        } catch {
          /* bad state: start from IndexedDB only */
        }
      } else if (ydoc.getXmlFragment(YDOC_FIELD).length > 0) {
        dirty.current = true;
      }
      ydoc.on("update", onUpdate);
      meta.observe(onMeta);
      listening = true;
      sessionRef.current = { ydoc, awareness };
      setSession({ ydoc, awareness });
      if (dirty.current && canEditRef.current) schedule();

      if (canEditRef.current) {
        transport = new SupabaseTransport(fetchLiveToken);
        offStatus = transport.onStatus(setLive);
        void transport.connect(docId, ydoc, awareness);
      }
    })();

    const onOnline = () => {
      if (dirty.current) void doSave();
      else setSaveState((s) => (s === "offline" ? "saved" : s));
    };
    const onOffline = () => setSaveState((s) => (s === "readonly" ? s : dirty.current ? "offline" : s));
    const onHide = () => {
      if (document.visibilityState === "hidden") void doSave({ keepalive: true });
    };
    const onPageHide = () => void doSave({ keepalive: true });
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      void doSave({ keepalive: true }).finally(() => {
        offStatus?.();
        transport?.disconnect();
        if (listening) {
          ydoc.off("update", onUpdate);
          meta.unobserve(onMeta);
        }
        awareness.destroy();
        void idb?.destroy();
        ydoc.destroy();
      });
      sessionRef.current = null;
      clearTimeout(timers.current.debounce);
      clearTimeout(timers.current.maxWait);
    };
    // One run per page (the component is keyed by doc id).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Local user for cursors.
  const userKey = user ? `${user.id}|${user.name}|${user.color}|${user.avatar_path ?? ""}` : "";
  useEffect(() => {
    if (!session || !user) return;
    session.awareness.setLocalStateField("user", { name: user.name, color: user.color, id: user.id, avatar_path: user.avatar_path ?? null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, userKey]);

  /** The title changed here: save it with the next save and show it live to others. */
  const setTitle = useMemo(
    () => (t: string) => {
      titleRef.current = t;
      sessionRef.current?.ydoc.getMap<string>("meta").set("title", t); // triggers a save through onUpdate
    },
    [],
  );

  /** Apply an update produced by the server (restore). */
  const applyServerUpdate = useMemo(
    () => (u: string) => {
      // Local origin on purpose: live peers receive it through the transport.
      if (sessionRef.current) Y.applyUpdate(sessionRef.current.ydoc, dec(u), "restore");
    },
    [],
  );

  return { ydoc: session?.ydoc ?? null, awareness: session?.awareness ?? null, ready, live, saveState, lastSavedAt, setTitle, applyServerUpdate, saveNow: doSave };
}

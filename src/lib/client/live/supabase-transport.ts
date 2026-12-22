"use client";
// Live editing over Supabase Realtime (the one place the browser talks to
// Supabase directly, with a 5-minute doc token for one page).
//
// Protocol on the private channel "doc:<id>" (broadcast, self: false):
//   sync1     { sv, from, reply? }  "here is my state vector" (sent on join; peers answer
//                                   with sync2 and, unless this is a reply, their own sync1)
//   sync2     { u, to }             the updates `to` is missing
//   update    { u }                 local Yjs updates, batched every 100 ms
//   awareness { u }                 names, colours and cursors (y-protocols awareness)
// Long payloads are split into chunks and joined again on arrival.
import * as Y from "yjs";
import { applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates, type Awareness } from "y-protocols/awareness";
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { REMOTE_ORIGIN, type DocTransport, type LiveStatusInfo } from "./transport";

export type LiveToken = { token: string | null; expiresAt?: string; supabaseUrl?: string; publishableKey?: string; reason?: string };
/** Throw an error with `status` 403/404 when access is gone; other errors are retried. */
export type TokenFetcher = (docId: string) => Promise<LiveToken>;

const BATCH_MS = 100;
const AWARENESS_MS = 80;
const CHUNK = 180_000; // characters of base64 per message (Realtime payloads are limited)
const RENEW_BEFORE_MS = 60_000;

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
const isEmptyUpdate = (u: Uint8Array) => u.byteLength <= 2;

type Payload = Record<string, unknown> & { u?: string };
type Chunk = { cid: string; i: number; n: number; part: string; meta: Payload };

export class SupabaseTransport implements DocTransport {
  private client: SupabaseClient | null = null;
  private channel: RealtimeChannel | null = null;
  private docId = "";
  private ydoc: Y.Doc | null = null;
  private awareness: Awareness | null = null;
  private listeners = new Set<(i: LiveStatusInfo) => void>();
  private info: LiveStatusInfo = { status: "connecting", peers: 0 };
  private pending: Uint8Array[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private awarenessChanged = new Set<number>();
  private awarenessTimer: ReturnType<typeof setTimeout> | null = null;
  private renewTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;
  private stopped = false;
  private joined = false;
  private chunks = new Map<string, { parts: string[]; got: number; at: number }>();

  constructor(private fetchToken: TokenFetcher) {}

  onStatus(cb: (i: LiveStatusInfo) => void) {
    this.listeners.add(cb);
    cb(this.info);
    return () => this.listeners.delete(cb);
  }

  async connect(docId: string, ydoc: Y.Doc, awareness: Awareness) {
    this.docId = docId;
    this.ydoc = ydoc;
    this.awareness = awareness;
    this.stopped = false;
    ydoc.on("update", this.onDocUpdate);
    awareness.on("update", this.onAwarenessUpdate);
    awareness.on("change", this.onAwarenessChange);
    window.addEventListener("online", this.onOnline);
    window.addEventListener("offline", this.onOffline);
    window.addEventListener("pagehide", this.onPageHide);
    await this.join();
  }

  disconnect() {
    this.stopped = true;
    this.sayGoodbye();
    this.ydoc?.off("update", this.onDocUpdate);
    this.awareness?.off("update", this.onAwarenessUpdate);
    this.awareness?.off("change", this.onAwarenessChange);
    window.removeEventListener("online", this.onOnline);
    window.removeEventListener("offline", this.onOffline);
    window.removeEventListener("pagehide", this.onPageHide);
    for (const t of [this.flushTimer, this.awarenessTimer, this.renewTimer, this.retryTimer]) if (t) clearTimeout(t);
    this.leaveChannel();
    void this.client?.realtime.disconnect();
    this.client = null;
    this.listeners.clear();
  }

  // ---------------------------------------------------------------------------
  private setStatus(next: Partial<LiveStatusInfo>) {
    this.info = { ...this.info, ...next };
    for (const l of this.listeners) l(this.info);
  }

  private peerCount() {
    if (!this.awareness) return 0;
    let n = 0;
    this.awareness.getStates().forEach((s, id) => {
      if (id !== this.awareness!.clientID && s && (s as { user?: unknown }).user) n++;
    });
    return n;
  }

  private leaveChannel() {
    this.joined = false;
    const ch = this.channel;
    // Clear first: removeChannel fires CLOSED synchronously, and the subscribe
    // callback ignores channels that are no longer current.
    this.channel = null;
    if (ch && this.client) void this.client.removeChannel(ch);
  }

  private async join() {
    if (this.stopped) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      this.setStatus({ status: "offline" });
      return;
    }
    this.setStatus({ status: this.attempt ? "retrying" : "connecting" });
    let tok: LiveToken;
    try {
      tok = await this.fetchToken(this.docId);
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 403 || status === 404) {
        this.setStatus({ status: "disabled", reason: "You no longer have edit access to this page" });
        return;
      }
      this.scheduleRetry();
      return;
    }
    if (this.stopped) return;
    if (!tok.token || !tok.supabaseUrl || !tok.publishableKey) {
      this.setStatus({ status: "disabled", reason: tok.reason ?? "Live editing is not available" });
      return;
    }
    if (!this.client) {
      this.client = createClient(tok.supabaseUrl, tok.publishableKey, {
        // Realtime only: no session, and its own storage key so it never clashes with another client.
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: `wl-live-${Math.random().toString(36).slice(2)}` },
        realtime: { params: { eventsPerSecond: 30 } },
      });
    }
    await this.client.realtime.setAuth(tok.token);
    this.scheduleRenew(tok.expiresAt);
    this.leaveChannel();
    const ch = this.client.channel(`doc:${this.docId}`, { config: { private: true, broadcast: { self: false, ack: false } } });
    ch.on("broadcast", { event: "update" }, ({ payload }) => this.receive(payload, (p) => this.applyRemote(p.u)));
    ch.on("broadcast", { event: "sync1" }, ({ payload }) => this.onSync1(payload as Payload));
    ch.on("broadcast", { event: "sync2" }, ({ payload }) =>
      this.receive(payload, (p) => {
        if (p.to === this.ydoc?.clientID) this.applyRemote(p.u);
      }),
    );
    ch.on("broadcast", { event: "awareness" }, ({ payload }) => {
      const u = (payload as Payload).u;
      if (u && this.awareness) applyAwarenessUpdate(this.awareness, dec(u), REMOTE_ORIGIN);
    });
    this.channel = ch;
    ch.subscribe((s) => {
      if (this.stopped || this.channel !== ch) return;
      if (s === "SUBSCRIBED") {
        this.joined = true;
        this.attempt = 0;
        this.setStatus({ status: "live", reason: undefined, peers: this.peerCount() });
        this.sendSync1(false);
        if (this.awareness) this.sendAwareness([this.awareness.clientID]);
      } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED") {
        this.joined = false;
        this.scheduleRetry();
      }
    });
  }

  private scheduleRetry() {
    if (this.stopped) return;
    this.leaveChannel();
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      this.setStatus({ status: "offline" });
      return;
    }
    if (this.retryTimer) return;
    const delay = Math.min(30_000, 1000 * 2 ** this.attempt) + Math.random() * 500;
    this.attempt = Math.min(this.attempt + 1, 6);
    this.setStatus({ status: "retrying" });
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.join();
    }, delay);
  }

  /** Renew the doc token a minute before it ends; losing edit access stops renewals. */
  private scheduleRenew(expiresAt?: string) {
    if (this.renewTimer) clearTimeout(this.renewTimer);
    const ms = expiresAt ? Math.max(10_000, new Date(expiresAt).getTime() - Date.now() - RENEW_BEFORE_MS) : 4 * 60_000;
    this.renewTimer = setTimeout(async () => {
      if (this.stopped || !this.client) return;
      try {
        const tok = await this.fetchToken(this.docId);
        if (!tok.token) {
          this.setStatus({ status: "disabled", reason: tok.reason });
          this.leaveChannel();
          return;
        }
        await this.client.realtime.setAuth(tok.token);
        this.scheduleRenew(tok.expiresAt);
      } catch (e) {
        const status = (e as { status?: number }).status;
        if (status === 403 || status === 404) {
          this.leaveChannel();
          this.setStatus({ status: "disabled", reason: "You no longer have edit access to this page" });
        } else {
          this.renewTimer = setTimeout(() => this.scheduleRenew(), 15_000);
        }
      }
    }, ms);
  }

  // ---------------------------------------------------------------------------
  private send(event: string, payload: Payload) {
    const ch = this.channel;
    if (!ch || !this.joined) return;
    const u = payload.u;
    if (typeof u === "string" && u.length > CHUNK) {
      const cid = Math.random().toString(36).slice(2);
      const n = Math.ceil(u.length / CHUNK);
      const meta = { ...payload, u: undefined };
      for (let i = 0; i < n; i++) {
        const c: Chunk = { cid, i, n, part: u.slice(i * CHUNK, (i + 1) * CHUNK), meta };
        void ch.send({ type: "broadcast", event, payload: c });
      }
      return;
    }
    void ch.send({ type: "broadcast", event, payload });
  }

  private receive(raw: unknown, done: (p: Payload & { u: string }) => void) {
    const p = raw as Payload & Partial<Chunk>;
    if (p.cid && typeof p.n === "number" && typeof p.i === "number" && typeof p.part === "string") {
      const now = Date.now();
      for (const [k, v] of this.chunks) if (now - v.at > 60_000) this.chunks.delete(k);
      const entry = this.chunks.get(p.cid) ?? { parts: new Array<string>(p.n), got: 0, at: now };
      if (!entry.parts[p.i]) {
        entry.parts[p.i] = p.part;
        entry.got++;
      }
      this.chunks.set(p.cid, entry);
      if (entry.got === p.n) {
        this.chunks.delete(p.cid);
        done({ ...(p.meta ?? {}), u: entry.parts.join("") } as Payload & { u: string });
      }
      return;
    }
    if (typeof p.u === "string") done(p as Payload & { u: string });
  }

  private applyRemote(u: unknown) {
    if (typeof u !== "string" || !this.ydoc) return;
    try {
      Y.applyUpdate(this.ydoc, dec(u), REMOTE_ORIGIN);
    } catch (e) {
      console.warn("[workloop] bad live update", e);
    }
  }

  private sendSync1(reply: boolean) {
    if (!this.ydoc) return;
    this.send("sync1", { sv: enc(Y.encodeStateVector(this.ydoc)), from: this.ydoc.clientID, reply });
  }

  private onSync1 = (p: Payload) => {
    if (!this.ydoc || typeof p.sv !== "string" || typeof p.from !== "number" || p.from === this.ydoc.clientID) return;
    // Small random delay so several peers don't all answer in the same instant.
    setTimeout(() => {
      if (!this.ydoc) return;
      try {
        const diff = Y.encodeStateAsUpdate(this.ydoc, dec(p.sv as string));
        if (!isEmptyUpdate(diff)) this.send("sync2", { u: enc(diff), to: p.from });
      } catch {
        /* ignore bad vectors */
      }
      if (!p.reply) this.sendSync1(true);
    }, Math.random() * 250);
  };

  private onDocUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === REMOTE_ORIGIN) return;
    if (!this.joined) return; // offline edits reach peers through sync1/sync2 after reconnecting
    this.pending.push(update);
    if (!this.flushTimer) this.flushTimer = setTimeout(this.flush, BATCH_MS);
  };

  private flush = () => {
    this.flushTimer = null;
    if (!this.pending.length) return;
    const merged = this.pending.length === 1 ? this.pending[0]! : Y.mergeUpdates(this.pending);
    this.pending = [];
    this.send("update", { u: enc(merged) });
  };

  private onAwarenessUpdate = ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
    if (origin === REMOTE_ORIGIN) return;
    for (const id of [...added, ...updated, ...removed]) this.awarenessChanged.add(id);
    if (!this.awarenessTimer) {
      this.awarenessTimer = setTimeout(() => {
        this.awarenessTimer = null;
        const ids = [...this.awarenessChanged];
        this.awarenessChanged.clear();
        this.sendAwareness(ids);
      }, AWARENESS_MS);
    }
  };

  private onAwarenessChange = () => {
    const peers = this.peerCount();
    if (peers !== this.info.peers) this.setStatus({ peers });
  };

  private sendAwareness(ids: number[]) {
    if (!this.awareness || !ids.length) return;
    this.send("awareness", { u: enc(encodeAwarenessUpdate(this.awareness, ids)) });
  }

  private sayGoodbye() {
    if (!this.awareness || !this.joined) return;
    removeAwarenessStates(this.awareness, [this.awareness.clientID], "goodbye");
    this.flush();
    this.sendAwareness([this.awareness.clientID]);
  }

  private onPageHide = () => this.sayGoodbye();

  private onOnline = () => {
    this.attempt = 0;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    void this.join();
  };

  private onOffline = () => {
    this.leaveChannel();
    this.setStatus({ status: "offline", peers: 0 });
    // Peers' cursors go stale while offline.
    if (this.awareness) {
      const others = [...this.awareness.getStates().keys()].filter((id) => id !== this.awareness!.clientID);
      removeAwarenessStates(this.awareness, others, REMOTE_ORIGIN);
    }
  };
}

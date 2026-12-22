"use client";
// Live editing transport, kept behind an interface so the Supabase Realtime
// implementation can be swapped (WebSocket route, Hocuspocus) without
// touching the editor. All transports carry the same Yjs data.
import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";

export type LiveStatus =
  /** Joining the channel. */
  | "connecting"
  /** Joined; edits sync live. */
  | "live"
  /** No network: edits stay on this device and merge later. */
  | "offline"
  /** Live editing is off (not set up on the server, or no edit access); saves still work. */
  | "disabled"
  /** Couldn't join; retrying with backoff. */
  | "retrying";

export type LiveStatusInfo = { status: LiveStatus; peers: number; reason?: string };

export interface DocTransport {
  /** Join the doc's channel and start syncing `ydoc` and `awareness`. Resolves once the first join attempt settles. */
  connect(docId: string, ydoc: Y.Doc, awareness: Awareness): Promise<void>;
  /** Leave the channel and stop all timers. */
  disconnect(): void;
  /** Subscribe to status changes; returns an unsubscribe function. */
  onStatus(cb: (info: LiveStatusInfo) => void): () => void;
}

/** Origin used when applying remote updates, so they are not sent back out. */
export const REMOTE_ORIGIN = Symbol("wl-remote");

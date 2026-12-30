import "server-only";
import { after } from "next/server";
import { createServiceClient, type Db } from "@/lib/server/supabase";
import { EVENT_MAP, allowedDetails, type Source } from "./catalog";
import type { PersonSource } from "./source";

/**
 * Usage counting on the server (WL-55). Code anywhere calls track(); counts wait in memory
 * and are written with one database call about every 30 seconds (usage_track), which does
 * nothing while an admin has statistics turned off. Counting never slows or breaks a request.
 */

export type UsageEvent = { event: string; source: Source; detail?: string; count?: number };

const FLUSH_MS = 30_000;
const MAX_KEYS = 500;
const MAX_COUNT = 1_000_000;

/** Is this event, from this source, with this detail, in the catalog? */
export function isAllowed(e: UsageEvent): boolean {
  const def = EVENT_MAP.get(e.event);
  if (!def || !def.sources.includes(e.source)) return false;
  const detail = e.detail ?? "";
  return def.detail ? allowedDetails(def).includes(detail) : detail === "";
}

type Pending = { events: UsageEvent[]; active: { user_id: string; source: PersonSource }[] };

/** Counts and active people waiting to be written. One per server process. */
export class UsageBuffer {
  private counts = new Map<string, number>();
  private active = new Map<string, { user_id: string; source: PersonSource }>();
  /** People already marked active today, so the same person isn't written again. */
  private seen = new Set<string>();
  private seenDay = "";
  private since = 0;

  constructor(private readonly now: () => number = Date.now) {}

  add(events: UsageEvent[]): void {
    for (const e of events) {
      if (!isAllowed(e)) {
        if (process.env.NODE_ENV !== "production") console.warn("[usage] not in the catalog, dropped:", e.event, e.source, e.detail ?? "");
        continue;
      }
      const n = Math.min(Math.max(Math.floor(e.count ?? 1), 0), MAX_COUNT);
      if (!n) continue;
      const key = `${e.source}\u0000${e.event}\u0000${e.detail ?? ""}`;
      if (!this.counts.has(key) && this.counts.size >= MAX_KEYS) continue;
      this.counts.set(key, Math.min((this.counts.get(key) ?? 0) + n, MAX_COUNT));
      this.start();
    }
  }

  markActive(userId: string, source: PersonSource): void {
    const day = new Date(this.now()).toISOString().slice(0, 10);
    if (day !== this.seenDay) {
      this.seen.clear();
      this.seenDay = day;
    }
    const key = `${userId}:${source}`;
    if (this.seen.has(key) || this.seen.size >= 100_000) return;
    this.seen.add(key);
    this.active.set(key, { user_id: userId, source });
    this.start();
  }

  /** True when something has waited long enough, or a lot is waiting. */
  due(): boolean {
    if (!this.counts.size && !this.active.size) return false;
    return this.now() - this.since >= FLUSH_MS || this.counts.size >= MAX_KEYS / 2;
  }

  /** Everything waiting, emptied. */
  take(): Pending {
    const events = [...this.counts].map(([key, count]) => {
      const [source, event, detail] = key.split("\u0000") as [Source, string, string];
      return { source, event, detail, count };
    });
    const active = [...this.active.values()];
    this.counts.clear();
    this.active.clear();
    this.since = 0;
    return { events, active };
  }

  /** Put back what a failed write took, so nothing is lost. */
  restore(p: Pending): void {
    this.add(p.events);
    for (const a of p.active) this.active.set(`${a.user_id}:${a.source}`, a);
    if (p.active.length) this.start();
  }

  private start() {
    if (!this.since) this.since = this.now();
  }
}

const buffer = new UsageBuffer();

/** Count one or more events. Cheap: only memory until the next flush. */
export function track(events: UsageEvent | UsageEvent[]): void {
  buffer.add(Array.isArray(events) ? events : [events]);
}

/** Mark a person active today on web, mobile or AI (for daily, weekly and monthly active users). */
export function markActive(userId: string, source: PersonSource): void {
  buffer.markActive(userId, source);
}

/**
 * Write what is waiting now. Used by the scheduler and when a flush is due. If the write
 * fails, the counts go back into memory for the next try. Never throws.
 */
export async function flushUsage(db: Db = createServiceClient()): Promise<void> {
  const pending = buffer.take();
  if (!pending.events.length && !pending.active.length) return;
  try {
    const { error } = await db.rpc("usage_track", { p_events: pending.events, p_active: pending.active });
    if (error) throw new Error(error.message);
  } catch (e) {
    buffer.restore(pending);
    console.error("[usage] could not save counts, will retry:", e instanceof Error ? e.message : e);
  }
}

/** After the response, write the buffer if it is due. Never throws. */
export function scheduleUsageFlush(): void {
  if (!buffer.due()) return;
  try {
    after(() => flushUsage().catch((e) => console.error("[usage] flush failed:", e)));
  } catch {
    /* outside a request scope (tests, scripts): the scheduler flushes later */
  }
}

import { durationBucket } from "./buckets";

export type TicketState = { category: string | null; createdAt: string | null; createdVia: string | null };

const CREATORS = new Set(["web", "mobile", "ai", "automation"]);

/**
 * Usage events for a ticket's status change (WL-55): every change, plus completed (with who
 * created it, and how long it took) when it moves into a Done status, or reopened when it
 * moves out of one. The caller adds its own source (who made the change).
 */
export function statusChangeEvents(before: TicketState, afterCategory: string | null, now = Date.now()): { event: string; detail?: string }[] {
  if (!afterCategory || before.category === afterCategory) return [];
  const out: { event: string; detail?: string }[] = [{ event: "ticket_status_changed" }];
  if (afterCategory === "done" && before.category !== "done") {
    out.push({ event: "ticket_completed", detail: before.createdVia && CREATORS.has(before.createdVia) ? before.createdVia : "unknown" });
    const created = before.createdAt ? Date.parse(before.createdAt) : NaN;
    if (Number.isFinite(created)) out.push({ event: "ticket_completion_time", detail: durationBucket(Math.max(now - created, 0)) });
  } else if (before.category === "done") {
    out.push({ event: "ticket_reopened" });
  }
  return out;
}

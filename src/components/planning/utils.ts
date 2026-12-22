import { formatPlainDate } from "@/lib/shared/dates";

/** Today's calendar day where the person is (not UTC), as YYYY-MM-DD. */
export function localToday(): string {
  return dateToPlain(new Date());
}

/** Plain date -> a local-midnight Date for pickers (never shifts the day). */
export function plainToDate(d: string | null | undefined): Date | undefined {
  if (!d) return undefined;
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y!, (m ?? 1) - 1, day ?? 1);
}

export function dateToPlain(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Sprint start/end are stored as 00:00 UTC of the calendar day: take the day part as is. */
export function sprintDay(ts: string | null | undefined): string | null {
  return ts ? ts.slice(0, 10) : null;
}

export function dayDiff(a: string, b: string): number {
  const [y1, m1, d1] = a.split("-").map(Number);
  const [y2, m2, d2] = b.split("-").map(Number);
  return Math.round((Date.UTC(y2!, m2! - 1, d2!) - Date.UTC(y1!, m1! - 1, d1!)) / 86400000);
}

export function sprintRange(s: { start_at: string | null; end_at: string | null }): string {
  const a = sprintDay(s.start_at);
  const b = sprintDay(s.end_at);
  if (!a && !b) return "No dates";
  const sameYear = a && b && a.slice(0, 4) === b.slice(0, 4);
  const opts: Intl.DateTimeFormatOptions = sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" };
  return `${a ? formatPlainDate(a, opts) : "?"} – ${b ? formatPlainDate(b, { month: "short", day: "numeric", year: "numeric" }) : "?"}`;
}

/** "3 days left", "Ends today", "2 days over". */
export function sprintTimeLeft(s: { end_at: string | null }): string | null {
  const end = sprintDay(s.end_at);
  if (!end) return null;
  const n = dayDiff(localToday(), end);
  if (n > 1) return `${n} days left`;
  if (n === 1) return "1 day left";
  if (n === 0) return "Ends today";
  return `${-n} day${n === -1 ? "" : "s"} over`;
}

export function pct(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

export function byId<T extends { id: string }>(rows: T[] | undefined): Map<string, T> {
  return new Map((rows ?? []).map((r) => [r.id, r]));
}

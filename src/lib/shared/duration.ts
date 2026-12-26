/**
 * WL-24: time spent written the way Jira does: "1w 2d 3h 30m", "1.5h", "90m", or a plain
 * number for hours. A day is 8 hours and a week 5 days (Jira's defaults).
 */
export const HOURS_PER_DAY = 8;
export const DAYS_PER_WEEK = 5;
const UNIT: Record<string, number> = { w: DAYS_PER_WEEK * HOURS_PER_DAY * 60, d: HOURS_PER_DAY * 60, h: 60, m: 1 };
/** Longest single log: 30 working days. */
export const MAX_LOG_MINUTES = 14400;

/** Minutes from text, or null when it isn't a time ("", "abc", "0", "3x"). */
export function parseDuration(text: string): number | null {
  const s = text.trim().toLowerCase().replace(/,/g, ".");
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return round(Number(s) * 60);
  const re = /(\d+(?:\.\d+)?)\s*(w|d|h|m)(?![a-z])/g;
  let total = 0;
  let used = "";
  for (const m of s.matchAll(re)) {
    total += Number(m[1]) * UNIT[m[2]];
    used += m[0];
  }
  if (!used || s.replace(/\s+/g, "") !== used.replace(/\s+/g, "")) return null;
  return round(total);
}

const round = (n: number) => (Number.isFinite(n) && n >= 0.5 ? Math.round(n) : null);

/** "2h 30m", "1d 4h" (8-hour days), "45m", "0m". Weeks are shown as days. */
export function formatMinutes(min: number): string {
  if (!min || min < 1) return "0m";
  const d = Math.floor(min / (HOURS_PER_DAY * 60));
  const h = Math.floor((min % (HOURS_PER_DAY * 60)) / 60);
  const m = Math.round(min % 60);
  return [d ? `${d}d` : "", h ? `${h}h` : "", m ? `${m}m` : ""].filter(Boolean).join(" ");
}

/** Time spent against the estimate (hours), for the ticket's time bar. */
export function timeSummary(spentMin: number, estimateHours: number | null | undefined) {
  const est = estimateHours ? Math.round(estimateHours * 60) : 0;
  return {
    spent: spentMin,
    estimate: est || null,
    left: est ? Math.max(est - spentMin, 0) : null,
    over: est ? Math.max(spentMin - est, 0) : 0,
    pct: est ? Math.min(100, Math.round((spentMin / est) * 100)) : null,
  };
}

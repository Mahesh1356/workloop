/**
 * WL-24: automatic time tracking. Working time is counted 9:00–17:00, Monday to Friday,
 * so a working day is 8 hours.
 */
export const WORK_DAY_MINUTES = 8 * 60;

/** "2h 30m", "1d 4h" (8-hour days), "45m", "0m". */
export function formatWorkMinutes(min: number): string {
  if (!min || min < 1) return "0m";
  const d = Math.floor(min / WORK_DAY_MINUTES);
  const h = Math.floor((min % WORK_DAY_MINUTES) / 60);
  const m = Math.round(min % 60);
  return [d ? `${d}d` : "", h ? `${h}h` : "", m ? `${m}m` : ""].filter(Boolean).join(" ");
}

/** Working time against the hours estimate, for the ticket's time bar. */
export function workTimeSummary(minutes: number, estimateHours: number | null | undefined) {
  const est = estimateHours ? Math.round(estimateHours * 60) : 0;
  return {
    estimate: est || null,
    left: est ? Math.max(est - minutes, 0) : null,
    over: est ? Math.max(minutes - est, 0) : 0,
    pct: est ? Math.min(100, Math.round((minutes / est) * 100)) : null,
  };
}

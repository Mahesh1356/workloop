/**
 * WQL dates in a person's time zone: now(), startOfWeek(), -7d, now() + 2w, 2026-12-31.
 * Gives both a plain day (for due and start dates) and an exact moment (for created, updated…).
 */
import type { Value } from "./parse";

export type WqlTime = { day: string; at: string };

const pad = (n: number) => String(n).padStart(2, "0");

/** Wall-clock parts of a moment in a time zone. */
function parts(d: Date, tz: string) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  const o = Object.fromEntries(f.formatToParts(d).map((p) => [p.type, p.value]));
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour, mi: +o.minute, s: +o.second };
}

/** The moment when the wall clock in `tz` shows y-m-d h:mi. */
export function zoned(y: number, m: number, d: number, h: number, mi: number, tz: string): Date {
  const guess = Date.UTC(y, m - 1, d, h, mi);
  let t = guess;
  for (let i = 0; i < 3; i++) {
    const p = parts(new Date(t), tz);
    const shown = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi);
    t += guess - shown;
  }
  return new Date(t);
}

const UNIT_MS: Record<string, number> = { m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 };

function shift(at: Date, offset: string | null): Date {
  if (!offset) return at;
  const m = /^(-?)(\d+)([wdhm])$/.exec(offset);
  if (!m) return at;
  return new Date(at.getTime() + (m[1] ? -1 : 1) * Number(m[2]) * UNIT_MS[m[3]]);
}

/** Turn a date value into a day and a moment. `now` and `tz` make it testable. */
export function resolveTime(v: Value, tz: string, now = new Date()): WqlTime {
  const at = (d: Date): WqlTime => {
    const p = parts(d, tz);
    return { day: `${p.y}-${pad(p.m)}-${pad(p.d)}`, at: d.toISOString() };
  };
  if (v.kind === "relative") return at(shift(now, v.value));
  if (v.kind === "text") {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/.exec(v.value)!;
    return { day: `${m[1]}-${m[2]}-${m[3]}`, at: zoned(+m[1], +m[2], +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0, tz).toISOString() };
  }
  if (v.kind !== "func") throw new Error("not a date");
  const p = parts(now, tz);
  const dow = (new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay() + 6) % 7; // Monday = 0
  const day = (y: number, m: number, d: number, end = false) => (end ? new Date(zoned(y, m, d + 1, 0, 0, tz).getTime() - 1) : zoned(y, m, d, 0, 0, tz));
  const lastOfMonth = new Date(Date.UTC(p.y, p.m, 0)).getUTCDate();
  let base: Date;
  switch (v.name.toLowerCase()) {
    case "now": base = now; break;
    case "startofday": base = day(p.y, p.m, p.d); break;
    case "endofday": base = day(p.y, p.m, p.d, true); break;
    case "startofweek": base = day(p.y, p.m, p.d - dow); break;
    case "endofweek": base = day(p.y, p.m, p.d - dow + 6, true); break;
    case "startofmonth": base = day(p.y, p.m, 1); break;
    case "endofmonth": base = day(p.y, p.m, lastOfMonth, true); break;
    case "startofyear": base = day(p.y, 1, 1); break;
    case "endofyear": base = day(p.y, 12, 31, true); break;
    default: throw new Error(`not a date function: ${v.name}`);
  }
  return at(shift(base, v.offset));
}

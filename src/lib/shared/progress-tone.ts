/**
 * The colour of a progress bar, so a glance tells how it's going.
 *
 * With a deadline (time used is known), compare progress with time used:
 * green on track (at most 5 points behind), yellow a little behind (up to 20), red far behind.
 * Past its date and not finished is red.
 * Without a deadline: yellow just started (under 30%), blue under way, green nearly done (75%+).
 * Finished is always green.
 */
export type ProgressTone = "green" | "yellow" | "red" | "blue";

export function progressTone(pct: number, opts: { timeUsedPct?: number | null; late?: boolean } = {}): ProgressTone {
  if (pct >= 100) return "green";
  if (opts.late) return "red";
  const t = opts.timeUsedPct;
  if (t != null) {
    const behind = t - pct;
    return behind <= 5 ? "green" : behind <= 20 ? "yellow" : "red";
  }
  return pct >= 75 ? "green" : pct >= 30 ? "blue" : "yellow";
}

/** CSS colour for a tone (the standard colours in globals.css). */
export const TONE_COLOR: Record<ProgressTone, string> = {
  green: "var(--tone-green)",
  yellow: "var(--tone-yellow)",
  red: "var(--tone-red)",
  blue: "var(--tone-blue)",
};

/** How much of the time from start to end has passed, 0–100; null without both dates. */
export function timeUsedPct(start: string | null | undefined, end: string | null | undefined, now = Date.now()): number | null {
  if (!start || !end) return null;
  const a = Date.parse(start), b = Date.parse(end);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return null;
  return Math.max(0, Math.min(100, Math.round(((now - a) / (b - a)) * 100)));
}

/** Colour straight from the numbers. */
export function progressColor(pct: number, opts?: { timeUsedPct?: number | null; late?: boolean }): string {
  return TONE_COLOR[progressTone(pct, opts)];
}

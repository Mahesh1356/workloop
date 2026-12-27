/**
 * The app's colour language (docs/ui-rules.md, Colour). The base is black, white and grey;
 * colour is added only for one of two reasons, and always from these short lists:
 *
 * 1. Meaning: is this good, bad, needs care, or just informative? Use `TONE`.
 * 2. Telling things apart that are equals (ticket sections, file kinds, question kinds):
 *    use `ACCENT`. These never mean good or bad.
 *
 * Status, priority and chart series have their own scales (`--status-*`, `--priority-*`,
 * `--chart-*`). Everything else stays grey: don't add a colour because a screen looks plain.
 * Values are CSS colours for the `tint` / `tint-square` helpers and StatCard's `tone`;
 * the helpers mute them so they sit quietly on white and on near-black.
 */
export const TONE = {
  /** Done, saved, connected, on track, went up when up is good. */
  success: "var(--tone-green)",
  /** Needs care soon: due today, at risk, draft, waiting, near a limit. */
  warning: "var(--tone-yellow)",
  /** Something is wrong or late: errors, overdue, blocked, failed, reopened. */
  danger: "var(--tone-red)",
  /** Worth noticing, not good or bad: active now, new, a tip. */
  info: "var(--tone-blue)",
  /** No meaning: the default. */
  neutral: "var(--muted-foreground)",
} as const;
export type Tone = keyof typeof TONE;

/** Four muted colours for telling equals apart. Pick by position; never for meaning. */
export const ACCENT = {
  blue: "var(--tone-blue)",
  violet: "var(--tone-violet)",
  teal: "var(--tone-cyan)",
  pink: "var(--tone-pink)",
} as const;
export type Accent = keyof typeof ACCENT;

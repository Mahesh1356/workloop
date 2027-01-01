/**
 * Undo and redo for the flow builder, kept apart from React so it can be tested. Changes
 * made within `pauseMs` of each other (typing in a field) count as one step; the oldest
 * steps fall off after `limit`.
 */
export type History<T> = { past: T[]; future: T[]; at: number };

export const HISTORY_PAUSE_MS = 700;
export const HISTORY_LIMIT = 100;

export function newHistory<T>(): History<T> {
  return { past: [], future: [], at: 0 };
}

/** Note that `before` is about to be replaced by a change made at `now`. */
export function recordChange<T>(h: History<T>, before: T, now: number, pauseMs = HISTORY_PAUSE_MS, limit = HISTORY_LIMIT): History<T> {
  const past = now - h.at > pauseMs || !h.past.length ? [...h.past.slice(-(limit - 1)), before] : h.past;
  return { past, future: [], at: now };
}

/** Step back from `current`: the state to show, and the new history (null when there's nothing to undo). */
export function undoStep<T>(h: History<T>, current: T): { state: T; history: History<T> } | null {
  const prev = h.past[h.past.length - 1];
  if (prev === undefined) return null;
  return { state: prev, history: { past: h.past.slice(0, -1), future: [current, ...h.future], at: 0 } };
}

/** Step forward again after an undo. */
export function redoStep<T>(h: History<T>, current: T): { state: T; history: History<T> } | null {
  const next = h.future[0];
  if (next === undefined) return null;
  return { state: next, history: { past: [...h.past, current], future: h.future.slice(1), at: 0 } };
}

/** Whether a key press is an undo or redo shortcut (not while typing in a field). */
export function historyKey(e: { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }, typing: boolean): "undo" | "redo" | null {
  if (typing || !(e.metaKey || e.ctrlKey)) return null;
  const k = e.key.toLowerCase();
  if (k === "z" && !e.shiftKey) return "undo";
  if ((k === "z" && e.shiftKey) || k === "y") return "redo";
  return null;
}

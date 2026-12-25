import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";

/** Whether a value is a position key we can place things around ("a0", "a1V"…). */
export function isRankKey(key: string): boolean {
  try {
    generateKeyBetween(key, null);
    return true;
  } catch {
    return false;
  }
}

/** A neighbour we can't read is treated as the end of the list, so one bad row can't block creating or moving. */
function usable(key: string | null | undefined): string | null {
  return key && isRankKey(key) ? key : null;
}

/** Sortable text keys: moving a card changes one row. Compare with plain < (collate "C"). */
export function rankBetween(before: string | null | undefined, after: string | null | undefined): string {
  const b = usable(before);
  const a = usable(after);
  return generateKeyBetween(b, a !== null && b !== null && a <= b ? null : a);
}

export function ranksBetween(before: string | null | undefined, after: string | null | undefined, n: number): string[] {
  const b = usable(before);
  const a = usable(after);
  return generateNKeysBetween(b, a !== null && b !== null && a <= b ? null : a, n);
}

export function compareRank(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

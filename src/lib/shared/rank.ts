import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";

/** Sortable text keys: moving a card changes one row. Compare with plain < (collate "C"). */
export function rankBetween(before: string | null | undefined, after: string | null | undefined): string {
  return generateKeyBetween(before ?? null, after ?? null);
}

export function ranksBetween(before: string | null | undefined, after: string | null | undefined, n: number): string[] {
  return generateNKeysBetween(before ?? null, after ?? null, n);
}

export function compareRank(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

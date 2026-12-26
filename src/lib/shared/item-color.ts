/**
 * A steady colour for things that don't pick their own (doc spaces, forms):
 * the same id always gets the same hue, so a space or form looks the same in
 * the side menu, on its card, on its own page and in pickers.
 */
export function hueOf(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

/** The colour itself, for a `--tint` or an icon. */
export function hueColor(id: string): string {
  return `oklch(0.62 0.13 ${hueOf(id)})`;
}

/** A lighter version for an icon on the dark side menu. */
export function hueIconColor(id: string): string {
  return `oklch(0.74 0.12 ${hueOf(id)})`;
}

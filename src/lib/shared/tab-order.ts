/**
 * Put tabs in a person's saved order. Tabs they never placed (new ones, or ones added in a
 * later version) keep their standard spot after the tab that comes before them; unknown
 * saved slugs are ignored. Pure, so it's the same on the server and in tests.
 */
export function orderSlugs(standard: readonly string[], saved: readonly string[] | null | undefined): string[] {
  if (!saved?.length) return [...standard];
  const known = new Set(standard);
  const out = [...new Set(saved.filter((s) => known.has(s)))];
  standard.forEach((s, i) => {
    if (out.includes(s)) return;
    const before = standard.slice(0, i).reverse().find((p) => out.includes(p));
    out.splice(before === undefined ? 0 : out.indexOf(before) + 1, 0, s);
  });
  return out;
}

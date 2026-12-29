/** Only allow same-site relative paths as post-sign-in destinations. */
export function safeNext(v: string | null | undefined, fallback = "/my-work"): string {
  if (!v?.startsWith("/") || v.startsWith("//") || v.startsWith("/\\")) return fallback;
  const base = "https://workloop.invalid";
  try {
    const target = new URL(v, base);
    if (target.origin !== base || target.pathname.startsWith("//") || decodeURIComponent(target.pathname).startsWith("/sign-in")) return fallback;
    return target.pathname + target.search + target.hash;
  } catch {
    return fallback;
  }
}

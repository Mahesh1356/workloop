/** Only allow same-site relative paths as post-sign-in destinations. */
export function safeNext(v: string | null | undefined, fallback = "/my-work"): string {
  if (!v || !v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\") || v.startsWith("/sign-in")) return fallback;
  return v;
}

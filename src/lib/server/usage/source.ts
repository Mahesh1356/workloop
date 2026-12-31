import type { Source } from "./catalog";

/** The phone app sends this User-Agent (workloop-mobile, lib/core/version.dart). */
const MOBILE_UA = /^WorkloopMobile\//;

export type PersonSource = Extract<Source, "web" | "mobile" | "ai">;

/**
 * Who made a request: an AI agent through the AI connection, the phone app (its token or
 * its User-Agent, which the in-app editor WebView also carries), or a person in the browser.
 */
export function requestSource(req: Request, opts: { viaAi?: boolean; appToken?: boolean } = {}): PersonSource {
  if (opts.viaAi) return "ai";
  if (opts.appToken || MOBILE_UA.test(req.headers.get("user-agent") ?? "")) return "mobile";
  return "web";
}

/** The phone app's version from its User-Agent ("WorkloopMobile/0.1.0"), if it is one. */
export function mobileVersion(userAgent: string | null): string | null {
  const m = /^WorkloopMobile\/([0-9][0-9A-Za-z.+-]{0,31})/.exec(userAgent ?? "");
  return m?.[1] ?? null;
}

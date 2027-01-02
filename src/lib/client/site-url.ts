/**
 * The address to put in links people copy or share: the workspace's site address (a custom
 * domain, when there is one), or else the address this page is open on. Set from /me when it loads.
 */
let site: string | null = null;

export function setSiteUrl(url: string | null | undefined) {
  site = url ? url.replace(/\/+$/, "") : null;
}

export function siteOrigin(): string {
  if (site) return site;
  return typeof window === "undefined" ? "" : window.location.origin;
}

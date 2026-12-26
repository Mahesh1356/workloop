/** Public project links and contacts (safe for the browser). */
export const SUPPORT_EMAIL = "mahesh@seozial.com";
export const SPONSORS_URL = "https://github.com/sponsors/Mahesh1356";
export const REPO_URL = "https://github.com/Mahesh1356/workloop";
export const DOCS_URL = `${REPO_URL}/tree/main/docs`;
/** Guides on the Workloop website. */
export const WEBSITE_DOCS_URL = "https://workloop.seozial.com/docs";
export const UPDATING_DOCS_URL = `${WEBSITE_DOCS_URL}/updating`;
export const MANUAL_UPDATE_DOCS_URL = `${WEBSITE_DOCS_URL}/manual-update`;

/** A prefilled "new issue" link for feature suggestions (nothing is sent by our server). */
export function featureRequestUrl(title: string, description: string, meta?: string): string {
  const body = [description.trim(), "", meta ? `---\n${meta}` : ""].join("\n").trim();
  const sp = new URLSearchParams({ title: title.trim(), body, labels: "feature-request" });
  return `${REPO_URL}/issues/new?${sp.toString()}`;
}

export function supportMailto(subject: string, body = ""): string {
  const sp = new URLSearchParams({ subject, body });
  return `mailto:${SUPPORT_EMAIL}?${sp.toString().replace(/\+/g, "%20")}`;
}

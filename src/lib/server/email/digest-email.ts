import { notificationHeadline, notificationUrl } from "@/lib/shared/notification-prefs";
import type { OutgoingEmail } from "./smtp";

/** One notice in an email, as public.email_digest_claim returns it. */
export type DigestItem = {
  id: string;
  kind: string;
  title: string;
  entity_type: string;
  entity_id: string;
  created_at: string;
  actor_name: string | null;
  project_key: string | null;
  item_number: number | null;
  doc_space_id: string | null;
};

export type DigestInput = {
  to: string;
  items: DigestItem[];
  base: string;
  links: { page: string; oneClick: string };
};

function itemKey(i: DigestItem): string | null {
  return i.project_key && i.item_number ? `${i.project_key}-${i.item_number}` : null;
}

/** "Priya assigned you WL-12 Fix login" */
function line(i: DigestItem): string {
  const key = itemKey(i);
  return `${notificationHeadline(i.kind, i.actor_name)} ${key ? `${key} ` : ""}${i.title}`.trim();
}

function oneLine(s: string, max: number): string {
  const t = s.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export function digestSubject(items: DigestItem[]): string {
  const first = oneLine(line(items[0]!), 110);
  return items.length === 1 ? first : `${first}, and ${items.length - 1} more`;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * A notification email: plain, with a text version, a link to each ticket or doc, and
 * unsubscribe in the footer and the headers mail apps use for one-click unsubscribe.
 * No tracking pixels and no rewritten links.
 */
export function digestEmail({ to, items, base, links }: DigestInput): OutgoingEmail {
  const settings = `${base}/settings/notifications`;
  const rows = items.map((i) => ({ text: line(i), url: `${base}${notificationUrl(i)}` }));
  const heading = items.length === 1 ? "You have a new notification" : `You have ${items.length} new notifications`;

  const text = [
    `${heading} in Workloop.`,
    "",
    ...rows.map((r) => `- ${oneLine(r.text, 300)}\n  ${r.url}`),
    "",
    `Open your inbox: ${base}/inbox`,
    "",
    "--",
    `Choose which emails you get: ${settings}`,
    `Unsubscribe from all Workloop emails: ${links.page}`,
  ].join("\n");

  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#f4f4f5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e4e4e7;border-radius:10px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b">
<tr><td style="padding:24px 24px 8px;font-size:16px;font-weight:600">${esc(heading)}</td></tr>
${rows
  .map(
    (r) =>
      `<tr><td style="padding:8px 24px"><a href="${esc(r.url)}" style="display:block;padding:12px 14px;border:1px solid #e4e4e7;border-radius:8px;color:#18181b;text-decoration:none;font-size:14px;line-height:1.45">${esc(oneLine(r.text, 300))}</a></td></tr>`,
  )
  .join("\n")}
<tr><td style="padding:16px 24px 24px"><a href="${esc(`${base}/inbox`)}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;font-size:14px;font-weight:500;padding:9px 16px;border-radius:7px">Open your inbox</a></td></tr>
</table>
<p style="max-width:560px;margin:16px auto 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.5;color:#71717a">
Sent by Workloop to ${esc(to)}. <a href="${esc(settings)}" style="color:#71717a">Choose which emails you get</a> · <a href="${esc(links.page)}" style="color:#71717a">Unsubscribe</a>
</p>
</td></tr></table></body></html>`;

  return {
    to,
    subject: digestSubject(items),
    text,
    html,
    headers: {
      "List-Unsubscribe": `<${links.oneClick}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      "Auto-Submitted": "auto-generated",
      "X-Auto-Response-Suppress": "All",
    },
  };
}

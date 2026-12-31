import { notificationUrl, notificationVerb, watchedVerb } from "@/lib/shared/notification-prefs";
import { emailLayout, esc, oneLine } from "./layout";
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
  /** For watched changes: what changed (title, description, status, deleted, restored). */
  changes?: string[] | null;
};

export type DigestInput = {
  to: string;
  /** The person's display name, for "Hi Priya,". */
  name?: string | null;
  items: DigestItem[];
  base: string;
  links: { page: string; oneClick: string };
};

function itemKey(i: DigestItem): string | null {
  return i.project_key && i.item_number ? `${i.project_key}-${i.item_number}` : null;
}

/** "WL-12: Fix login", or the page name. Notices store "WL-12 Fix login", so the key isn't repeated. */
export function digestLabel(i: DigestItem): string {
  const key = itemKey(i);
  const t = oneLine(i.title, 200);
  if (!key) return t;
  return `${key}: ${t.startsWith(`${key} `) ? t.slice(key.length + 1) : t}`;
}

/** The verb and what it's about: ["assigned you", "a ticket"]. */
function parts(i: DigestItem): [verb: string, thing: string] {
  const thing = i.entity_type === "doc" ? "a page" : "a ticket";
  switch (i.kind) {
    case "assigned":
      return ["assigned you", thing];
    case "mentioned":
      return ["mentioned you in", thing];
    case "commented":
      return ["commented on", thing];
    case "meeting":
      return [notificationVerb("meeting", i.changes), "a meeting"];
    case "watched_changed": {
      // "changed the title of", "edited the description of"; plain "changed" when we don't know what.
      const v = watchedVerb(i.changes);
      return [v === "updated" ? "changed" : v, `${thing} you're watching`];
    }
    default:
      return ["updated", thing];
  }
}

/** What happened, for the card: "Priya assigned you a ticket". */
export function digestAction(i: DigestItem): string {
  if (i.kind === "email_failing") return "Notification emails are paused";
  const [verb, thing] = parts(i);
  return `${i.actor_name || "Someone"} ${verb} ${thing}`;
}

/** What happened, naming it: "Priya assigned you WL-12: Fix login". */
function digestLine(i: DigestItem): string {
  if (i.kind === "email_failing") return digestAction(i);
  return `${i.actor_name || "Someone"} ${parts(i)[0]} ${digestLabel(i)}`;
}

/** The subject: one notice, or the newest plus "and 2 more". */
export function digestSubject(items: DigestItem[]): string {
  const first = oneLine(digestLine(items[0]!), 110);
  return items.length === 1 ? first : `${first}, and ${items.length - 1} more`;
}

/**
 * A notification email: who did what, on which ticket or page, with a link to
 * each, a text version, and unsubscribe in the footer and in the headers mail
 * apps use for one-click unsubscribe.
 */
export function digestEmail({ to, name, items, base, links }: DigestInput): OutgoingEmail {
  const settings = `${base}/settings/notifications`;
  const rows = items.map((i) => ({
    action: digestAction(i),
    label: i.kind === "email_failing" ? oneLine(i.title, 300) : digestLabel(i),
    open: i.kind === "email_failing" ? "Open email settings" : i.entity_type === "doc" ? "Open page" : i.entity_type === "meeting" ? "Open meeting" : "Open ticket",
    url: `${base}${notificationUrl(i)}`,
  }));
  const single = rows.length === 1;
  const heading = single ? rows[0]!.action : `You have ${rows.length} new notifications`;
  const first = name ? `Hi ${oneLine(name, 60)}, here's` : "Here's";
  const intro = single
    ? `${first} what happened in Workloop while you were away.`
    : `${first} what happened in Workloop while you were away. You haven't seen these in the app yet.`;
  const why = "You're getting this because email notifications are on for your Workloop account.";

  const text = [
    heading,
    "",
    intro,
    "",
    ...rows.flatMap((r) => (single ? [r.label, `${r.open}: ${r.url}`, ""] : [`- ${r.action}`, `  ${r.label}`, `  ${r.open}: ${r.url}`, ""])),
    ...(single ? [] : [`See everything in your inbox: ${base}/inbox`, ""]),
    "--",
    why,
    `Choose which emails you get: ${settings}`,
    `Unsubscribe from all Workloop emails: ${links.page}`,
  ].join("\n");

  const card = (r: (typeof rows)[number]) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e4e4e7;border-radius:8px;margin:0 0 10px"><tr><td style="padding:14px 16px">` +
    (single ? "" : `<div style="font-size:13px;line-height:1.4;color:#71717a;padding-bottom:4px">${esc(r.action)}</div>`) +
    `<div style="font-size:15px;line-height:1.45;font-weight:600;color:#18181b">${esc(r.label)}</div>` +
    `<div style="padding-top:10px"><a href="${esc(r.url)}" style="font-size:14px;font-weight:500;color:#18181b">${esc(r.open)} &rarr;</a></div>` +
    `</td></tr></table>`;

  const html = emailLayout({
    preview: single ? rows[0]!.label : rows.map((r) => r.action).join(" · "),
    heading,
    intro,
    body: rows.map(card).join("\n"),
    button: single ? undefined : { label: "Open your inbox", url: `${base}/inbox` },
    footer: `${esc(why)} Sent to ${esc(to)}.<br><a href="${esc(settings)}" style="color:#71717a">Choose which emails you get</a> · <a href="${esc(links.page)}" style="color:#71717a">Unsubscribe</a>`,
  });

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

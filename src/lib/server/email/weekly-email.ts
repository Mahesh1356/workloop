import { emailLayout, esc, oneLine } from "./layout";
import type { OutgoingEmail } from "./smtp";

/** What public.weekly_email_claim returns for one person (WL-22). */
export type WeeklyHighlights = {
  from: string;
  to: string;
  totals: { created: number; done: number; done_prev: number; open: number; overdue: number; avg_cycle_days: number | null } | null;
  projects: { project: { key: string; name: string }; health: string; reason: string | null; overdue: number }[];
  overdue: { key: string; title: string; project_key: string; number: number; days_overdue: number; assignee_name: string | null }[];
};

type WeeklyInput = { to: string; name: string | null; h: WeeklyHighlights; base: string; links: { page: string; oneClick: string } };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Dec 14" from "2026-12-14", in UTC so the day never shifts. */
function day(d: string): string {
  const [y, m, dd] = d.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, dd!)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** "3 more than the week before", "2 fewer than…", "the same as…". */
function versus(now: number, before: number): string {
  if (now === before) return "same as the week before";
  return `${Math.abs(now - before)} ${now > before ? "more" : "fewer"} than the week before`;
}

export function weeklySubject(h: WeeklyHighlights): string {
  const t = h.totals ?? { done: 0, created: 0, overdue: 0 };
  return `Your week in Workloop: ${t.done} done, ${t.created} new, ${t.overdue} overdue`;
}

/**
 * The Monday email: last week's numbers from the person's own dashboard view, projects that
 * are slipping or at risk, and the oldest overdue tickets. Says plainly that it only covers
 * what they can see, and how to turn it off.
 */
export function weeklyEmail({ to, name, h, base, links }: WeeklyInput): OutgoingEmail {
  const t = h.totals ?? { created: 0, done: 0, done_prev: 0, open: 0, overdue: 0, avg_cycle_days: null };
  const settings = `${base}/settings/notifications`;
  const dashboard = `${base}/dashboard`;
  const heading = `Last week: ${plural(t.done, "ticket")} done`;
  const intro = `${name ? `Hi ${oneLine(name, 60)}, here's` : "Here's"} how work moved from ${day(h.from)} to ${day(h.to)}, counting only the projects and people you can see on your dashboard.`;
  const stats: [string, string, string][] = [
    ["Done", String(t.done), versus(t.done, t.done_prev)],
    ["New", String(t.created), "tickets created"],
    ["Open", String(t.open), "not done yet"],
    ["Overdue", String(t.overdue), t.overdue ? "past their due date" : "nothing late"],
  ];
  const projects = h.projects.map((p) => ({
    label: `${p.project.name} (${p.project.key})`,
    state: p.health === "slipping" ? "Slipping" : "At risk",
    reason: p.reason ? oneLine(p.reason, 200) : `${plural(p.overdue, "overdue ticket")}`,
    url: `${base}/p/${encodeURIComponent(p.project.key)}`,
  }));
  const overdue = h.overdue.map((i) => ({
    label: `${i.key} ${oneLine(i.title, 120)}`,
    meta: `${plural(i.days_overdue, "day")} overdue${i.assignee_name ? ` · ${oneLine(i.assignee_name, 40)}` : " · nobody assigned"}`,
    url: `${base}/p/${encodeURIComponent(i.project_key)}/items/${i.number}`,
  }));
  const why = "You get this on Mondays because your role can see other people's numbers on the dashboard.";

  const text = [
    heading,
    "",
    intro,
    "",
    ...stats.map(([k, v, note]) => `${k}: ${v} (${note})`),
    ...(t.avg_cycle_days != null ? [`Tickets done last week took ${t.avg_cycle_days} days on average from start to done.`] : []),
    "",
    ...(projects.length ? ["Projects that need attention:", ...projects.flatMap((p) => [`- ${p.label}: ${p.state}`, `  ${p.reason}`, `  ${p.url}`]), ""] : ["No projects are slipping or at risk.", ""]),
    ...(overdue.length ? ["Oldest overdue tickets:", ...overdue.flatMap((o) => [`- ${o.label}`, `  ${o.meta}`, `  ${o.url}`]), ""] : []),
    `Open your dashboard: ${dashboard}`,
    "",
    "--",
    why,
    `Turn off the weekly summary: ${settings}`,
    `Unsubscribe from all Workloop emails: ${links.page}`,
  ].join("\n");

  const cell = ([k, v, note]: [string, string, string]) =>
    `<td width="25%" valign="top" style="padding:12px;border:1px solid #e4e4e7;border-radius:8px">` +
    `<div style="font-size:12px;color:#71717a">${esc(k)}</div>` +
    `<div style="font-size:22px;font-weight:600;line-height:1.3;color:#18181b">${esc(v)}</div>` +
    `<div style="font-size:11px;line-height:1.35;color:#71717a">${esc(note)}</div></td>`;
  const section = (title: string) => `<div style="font-size:13px;font-weight:600;color:#18181b;padding:18px 0 8px">${esc(title)}</div>`;
  const row = (label: string, meta: string, url: string, tag?: string) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #f4f4f5"><tr><td style="padding:9px 0">` +
    `<a href="${esc(url)}" style="font-size:14px;font-weight:500;color:#18181b;text-decoration:none">${esc(label)}</a>` +
    (tag ? ` <span style="font-size:11px;font-weight:600;color:${tag === "Slipping" ? "#b91c1c" : "#a16207"}">${esc(tag)}</span>` : "") +
    `<div style="font-size:12px;line-height:1.45;color:#71717a;padding-top:2px">${esc(meta)}</div></td></tr></table>`;

  const body = [
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="6" style="margin:0 -6px"><tr>${stats.map(cell).join("")}</tr></table>`,
    t.avg_cycle_days != null ? `<div style="font-size:12px;color:#71717a;padding-top:8px">Tickets done last week took ${esc(String(t.avg_cycle_days))} days on average from start to done.</div>` : "",
    section(projects.length ? "Projects that need attention" : "Projects"),
    projects.length ? projects.map((p) => row(p.label, p.reason, p.url, p.state)).join("") : `<div style="font-size:13px;color:#52525b">No projects are slipping or at risk.</div>`,
    overdue.length ? section("Oldest overdue tickets") + overdue.map((o) => row(o.label, o.meta, o.url)).join("") : "",
  ].join("\n");

  const html = emailLayout({
    preview: `${t.done} done, ${t.created} new, ${t.overdue} overdue${projects.length ? ` · ${plural(projects.length, "project")} need attention` : ""}`,
    heading,
    intro,
    body,
    button: { label: "Open your dashboard", url: dashboard },
    footer: `${esc(why)} Sent to ${esc(to)}.<br><a href="${esc(settings)}" style="color:#71717a">Turn off the weekly summary</a> · <a href="${esc(links.page)}" style="color:#71717a">Unsubscribe from all</a>`,
  });

  return {
    to,
    subject: weeklySubject(h),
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

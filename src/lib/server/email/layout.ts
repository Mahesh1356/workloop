/**
 * The one look every Workloop email shares: a white card on a light grey page, a
 * short heading, a line of explanation, the content, an optional button and a
 * footer that says why the person got it. Inline styles only, because mail apps
 * drop <style> blocks. No images, tracking pixels or rewritten links.
 */

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Collapse line breaks and spaces, and cut to `max` characters. */
export function oneLine(s: string, max: number): string {
  const t = s.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export type LayoutInput = {
  /** Shown by mail apps next to the subject, before the email is opened. */
  preview: string;
  heading: string;
  /** Plain text under the heading. */
  intro?: string;
  /** Ready-made, already escaped HTML for the middle of the card. */
  body?: string;
  button?: { label: string; url: string };
  /** Ready-made, already escaped HTML for the small print under the card. */
  footer: string;
};

export function emailLayout({ preview, heading, intro, body, button, footer }: LayoutInput): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(heading)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e4e4e7;border-radius:10px;font-family:${FONT};color:#18181b">
<tr><td style="padding:22px 24px 0;font-size:13px;font-weight:600;letter-spacing:.02em;color:#71717a">Workloop</td></tr>
<tr><td style="padding:6px 24px 0;font-size:18px;line-height:1.35;font-weight:600">${esc(heading)}</td></tr>
${intro ? `<tr><td style="padding:8px 24px 0;font-size:14px;line-height:1.5;color:#52525b">${esc(intro)}</td></tr>` : ""}
${body ? `<tr><td style="padding:16px 24px 0">${body}</td></tr>` : ""}
${button ? `<tr><td style="padding:20px 24px 0"><a href="${esc(button.url)}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;font-size:14px;font-weight:500;padding:10px 18px;border-radius:7px">${esc(button.label)}</a></td></tr>` : ""}
<tr><td style="padding:24px 0 0"></td></tr>
</table>
<p style="max-width:560px;margin:16px auto 0;font-family:${FONT};font-size:12px;line-height:1.55;color:#71717a">${footer}</p>
</td></tr></table></body></html>`;
}

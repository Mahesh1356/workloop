/**
 * Email (SMTP) providers the setup form knows. Picking one fills in the server
 * and port; "Other" leaves them blank. `docs` is the section of the website's
 * email guide that says where to get the username and password.
 * Safe for the browser: no secrets here.
 */
export const EMAIL_DOCS_URL = "https://workloop.seozial.com/docs/email";

export type EmailPreset = {
  id: string;
  label: string;
  host: string;
  port: 465 | 587;
  /** What the provider calls the username, shown as the field's hint. */
  userHint: string;
  /** What the provider calls the password. */
  passwordHint: string;
};

export const EMAIL_PRESETS: EmailPreset[] = [
  { id: "gmail", label: "Gmail", host: "smtp.gmail.com", port: 465, userHint: "Your Gmail address", passwordHint: "An app password (not your Gmail password)" },
  { id: "google-workspace", label: "Google Workspace", host: "smtp.gmail.com", port: 465, userHint: "Your work address", passwordHint: "An app password" },
  { id: "microsoft-365", label: "Microsoft 365 / Outlook", host: "smtp.office365.com", port: 587, userHint: "Your Microsoft 365 address", passwordHint: "Your password, or an app password with two-step sign-in. Microsoft is turning SMTP passwords off; see the guide" },
  { id: "zoho", label: "Zoho Mail", host: "smtp.zoho.com", port: 465, userHint: "Your Zoho address", passwordHint: "An app-specific password" },
  { id: "resend", label: "Resend", host: "smtp.resend.com", port: 465, userHint: "resend", passwordHint: "Your Resend API key" },
  { id: "sendgrid", label: "SendGrid", host: "smtp.sendgrid.net", port: 587, userHint: "apikey", passwordHint: "Your SendGrid API key" },
  { id: "mailgun", label: "Mailgun", host: "smtp.mailgun.org", port: 587, userHint: "Your Mailgun SMTP login (postmaster@…)", passwordHint: "Its SMTP password" },
  { id: "postmark", label: "Postmark", host: "smtp.postmarkapp.com", port: 587, userHint: "Your Server API token", passwordHint: "The same Server API token" },
  { id: "amazon-ses", label: "Amazon SES", host: "email-smtp.us-east-1.amazonaws.com", port: 587, userHint: "Your SES SMTP username", passwordHint: "Your SES SMTP password (change the region in the server if needed)" },
  { id: "other", label: "Other", host: "", port: 587, userHint: "Usually your email address", passwordHint: "Your SMTP password" },
];

export const SMTP_PORTS = [465, 587] as const;

export function emailPreset(id: string | null | undefined): EmailPreset {
  return EMAIL_PRESETS.find((p) => p.id === id) ?? EMAIL_PRESETS[EMAIL_PRESETS.length - 1]!;
}

/** The website guide, opened at the chosen provider's section. */
export function emailDocsUrl(presetId?: string | null): string {
  const p = EMAIL_PRESETS.find((x) => x.id === presetId);
  return p && p.id !== "other" ? `${EMAIL_DOCS_URL}#${p.id}` : EMAIL_DOCS_URL;
}

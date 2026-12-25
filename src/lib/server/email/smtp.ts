import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import nodemailer from "nodemailer";
import { allowPrivate, isPrivateAddress } from "@/lib/server/notify/send";
import { emailLayout, esc } from "./layout";

/** What's needed to talk to the workspace's mail server. */
export type SmtpSettings = {
  host: string;
  port: 465 | 587;
  username: string;
  password: string;
  from_name: string;
  from_address: string;
};

export type OutgoingEmail = { to: string; subject: string; text: string; html?: string; headers?: Record<string, string> };

/**
 * A readable reason an email couldn't go out. `permanent` means retrying won't
 * help until an admin fixes the connection (wrong password, account closed,
 * from address refused); temporary ones (timeouts, busy server) are retried.
 */
export class EmailError extends Error {
  /** `recipient`: only this person's address was refused; the connection itself is fine. */
  constructor(message: string, public permanent: boolean, public recipient = false) {
    super(message);
  }
}

const TIMEOUT_MS = 10_000;

/** "Workloop <team@example.com>", with the name quoted when it needs it. */
export function fromHeader(name: string, address: string): string {
  const clean = name.replace(/[\r\n"<>]/g, "").trim();
  return clean ? `"${clean}" <${address}>` : address;
}

/**
 * The address to connect to. Servers on private networks are refused (outside
 * local testing), and the checked address is the one used, so a name can't
 * switch to a private address between the check and the connection.
 */
async function connectAddress(host: string): Promise<string> {
  if (allowPrivate()) return host;
  const addrs = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
  if (!addrs.length) throw new EmailError(`Couldn't find the server ${host}. Check the spelling.`, true);
  if (addrs.some(isPrivateAddress)) throw new EmailError("That server is on a private network, which isn't allowed.", true);
  return addrs[0]!;
}

async function transport(s: SmtpSettings) {
  const address = await connectAddress(s.host);
  return nodemailer.createTransport({
    host: address,
    port: s.port,
    secure: s.port === 465,
    requireTLS: s.port === 587,
    auth: { user: s.username, pass: s.password },
    tls: { servername: isIP(s.host) ? undefined : s.host },
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS * 2,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}

/** Turns a mail library error into a sentence for people, and whether to stop retrying. */
export function explainSmtpError(e: unknown): EmailError {
  if (e instanceof EmailError) return e;
  const err = (e ?? {}) as { code?: string; responseCode?: number; message?: string; command?: string };
  const code = err.code ?? "";
  const rc = err.responseCode ?? 0;
  const msg = (err.message ?? String(e)).replace(/\s+/g, " ").trim();
  if (code === "EAUTH" || rc === 535 || rc === 534) {
    return new EmailError("The server refused the username or password. Some providers need an app password; see the docs.", true);
  }
  if (/wrong version number|ssl3_get_record|tls/i.test(msg) && (code === "ESOCKET" || code === "ETLS")) {
    return new EmailError("The secure connection failed. Port 465 and 587 use different security; try the other one.", true);
  }
  if (code === "ETIMEDOUT" || code === "ECONNECTION" || code === "ESOCKET" || code === "EDNS" || code === "ECONNREFUSED") {
    return new EmailError("Couldn't reach the mail server. Check the server and port, and that it accepts connections from the internet.", false);
  }
  if (/^RCPT/i.test(err.command ?? "") && rc >= 500) {
    return new EmailError(`The server refused this person's address${msg ? `: ${msg.slice(0, 160)}` : ""}.`, true, true);
  }
  if (code === "EENVELOPE" || rc === 550 || rc === 553 || rc === 554 || rc === 501) {
    return new EmailError(`The server refused the email${msg ? `: ${msg.slice(0, 160)}` : ""}. Check that the from address is allowed to send on this account.`, true);
  }
  if (rc >= 400 && rc < 500) return new EmailError(`The server is busy (${rc}); it will be tried again.`, false);
  return new EmailError(msg ? msg.slice(0, 200) : "The email couldn't be sent.", false);
}

/** Logs in to the server, then closes. Throws EmailError. */
export async function verifySmtp(s: SmtpSettings): Promise<void> {
  const t = await transport(s);
  try {
    await t.verify();
  } catch (e) {
    throw explainSmtpError(e);
  } finally {
    t.close();
  }
}

/** One connection for several emails (a batch of notification emails). Close it when done. */
export async function openMailer(s: SmtpSettings): Promise<{ send: (m: OutgoingEmail) => Promise<void>; close: () => void }> {
  const t = await transport(s);
  return {
    async send(m) {
      try {
        await t.sendMail({ from: fromHeader(s.from_name, s.from_address), to: m.to, subject: m.subject, text: m.text, html: m.html, headers: m.headers });
      } catch (e) {
        throw explainSmtpError(e);
      }
    },
    close: () => t.close(),
  };
}

/** Sends one email. Throws EmailError. */
export async function sendEmail(s: SmtpSettings, m: OutgoingEmail): Promise<void> {
  const mailer = await openMailer(s);
  try {
    await mailer.send(m);
  } finally {
    mailer.close();
  }
}

/** The email sent while connecting, so the admin sees it really arrives. */
/** The email sent when an admin connects or presses "Send a test email". */
export function testEmail(to: string, siteUrl: string | null): OutgoingEmail {
  const why = "You're getting this because you pressed Connect or Send a test email in Workloop's email settings.";
  const steps = [
    "Notification emails (assigned, mentioned, comments and changes to watched tickets) will now be sent from this address.",
    "Each person can choose which emails they get in Settings → Notifications.",
    "If this email landed in spam, add the SPF and DKIM records from your email provider to your domain. The email guide shows how.",
  ];
  const settings = siteUrl ? `${siteUrl.replace(/\/$/, "")}/settings/email` : null;
  return {
    to,
    subject: "Your Workloop email connection works",
    text: [
      "Your Workloop email connection works",
      "",
      `This is a test email from Workloop${siteUrl ? ` (${siteUrl})` : ""}. It reached you, so Workloop can send email with these settings.`,
      "",
      "What happens next:",
      ...steps.map((s) => `- ${s}`),
      "",
      ...(settings ? [`Email settings: ${settings}`, ""] : []),
      "--",
      why,
    ].join("\n"),
    html: emailLayout({
      preview: "Workloop can send email with these settings.",
      heading: "Your Workloop email connection works",
      intro: `This is a test email from Workloop${siteUrl ? ` (${siteUrl})` : ""}. It reached you, so Workloop can send email with these settings.`,
      body:
        `<div style="font-size:14px;font-weight:600;padding-bottom:6px">What happens next</div>` +
        `<ul style="margin:0;padding-left:20px;font-size:14px;line-height:1.55;color:#3f3f46">${steps.map((s) => `<li style="padding-bottom:6px">${esc(s)}</li>`).join("")}</ul>`,
      button: settings ? { label: "Open email settings", url: settings } : undefined,
      footer: `${esc(why)} Sent to ${esc(to)}.`,
    }),
  };
}


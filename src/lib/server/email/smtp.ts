import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import nodemailer from "nodemailer";
import { allowPrivate, isPrivateAddress } from "@/lib/server/notify/send";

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
export function testEmail(to: string, siteUrl: string | null): OutgoingEmail {
  const where = siteUrl ? ` at ${siteUrl}` : "";
  return {
    to,
    subject: "Workloop can send email",
    text:
      `This is a test from Workloop${where}.\n\n` +
      "Your email connection works. Notification emails will come from this address.\n\n" +
      "If this landed in spam, see the email guide for the SPF and DKIM records your domain needs.",
    html:
      `<p>This is a test from Workloop${where ? ` at <a href="${encodeURI(siteUrl!)}">${escapeHtml(siteUrl!)}</a>` : ""}.</p>` +
      "<p>Your email connection works. Notification emails will come from this address.</p>" +
      "<p style=\"color:#71717a\">If this landed in spam, see the email guide for the SPF and DKIM records your domain needs.</p>",
  };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError, badRequest, notFound } from "@/lib/api/errors";
import { appUrl } from "@/lib/server/app-url";
import { deleteEmail, loadEmail, saveEmail, setEmailEnabled } from "@/lib/server/email/store";
import { EmailError, sendEmail, testEmail, verifySmtp } from "@/lib/server/email/smtp";
import { EMAIL_PRESETS } from "@/lib/shared/email-presets";
import { emailView } from "./_lib";

const host = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Enter the mail server")
  .max(253)
  .regex(/^[a-z0-9.-]+$|^\[?[0-9a-f:.]+\]?$/i, "Enter just the server name, like smtp.example.com");

const body = z.object({
  version: z.number().int().min(0),
  preset: z.enum(EMAIL_PRESETS.map((p) => p.id) as [string, ...string[]]),
  host,
  port: z.union([z.literal(465), z.literal(587)], { error: "Use port 465 or 587" }),
  username: z.string().trim().min(1, "Enter the username").max(320),
  // Empty keeps the saved password (when there is one).
  password: z.string().max(500).optional(),
  from_name: z.string().trim().min(1, "Enter a from name").max(100).refine((v) => !/[\r\n]/.test(v), "One line only"),
  from_address: z.email("Enter a valid from address").max(320),
  enabled: z.boolean().default(true),
});

/** The workspace's email connection (no password). */
export const GET = route({ perm: "settings.manage" }, async () => emailView(await loadEmail()));

/**
 * Connect or change email. Nothing is saved until Workloop logs in to the server
 * and a test email to you goes out; if either fails, the answer says why.
 */
export const PUT = route({ perm: "settings.manage", body }, async ({ body: b, user }) => {
  const current = await loadEmail();
  const password = b.password?.length ? b.password : current?.password;
  if (!password) throw badRequest("Enter the password", { field: "password" });
  const settings = { host: b.host.replace(/^\[|\]$/g, ""), port: b.port as 465 | 587, username: b.username, password, from_name: b.from_name, from_address: b.from_address };
  try {
    await verifySmtp(settings);
    await sendEmail(settings, testEmail(user.email, (await appUrl()) ?? null));
  } catch (e) {
    const err = e instanceof EmailError ? e : new EmailError("The email couldn't be sent.", false);
    throw badRequest(err.message, { reason: "email_check_failed" });
  }
  const saved = await saveEmail({ ...settings, preset: b.preset, enabled: b.enabled }, user.id, b.version);
  if (saved === "conflict") throw new ApiError("version_conflict", "Someone else changed the email settings. Reload and try again.");
  return { ...emailView(await loadEmail()), test_sent_to: user.email };
});

/** Turn sending on or off, keeping the settings. */
export const PATCH = route({ perm: "settings.manage", body: z.object({ version: z.number().int().min(1), enabled: z.boolean() }) }, async ({ body: b }) => {
  const r = await setEmailEnabled(b.enabled, b.version);
  if (r === "missing") throw notFound("Email isn't connected");
  if (r === "conflict") throw new ApiError("version_conflict", "Someone else changed the email settings. Reload and try again.");
  return emailView(await loadEmail());
});

/** Disconnect: removes the settings and the password. */
export const DELETE = route({ perm: "settings.manage" }, async () => {
  await deleteEmail();
  return emailView(null);
});


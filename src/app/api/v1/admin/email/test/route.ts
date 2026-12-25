import { route } from "@/lib/api/route";
import { badRequest, notFound } from "@/lib/api/errors";
import { appUrl } from "@/lib/server/app-url";
import { loadEmail, recordEmailResult } from "@/lib/server/email/store";
import { EmailError, sendEmail, testEmail } from "@/lib/server/email/smtp";
import { emailView } from "../_lib";

/** Send a test email to yourself with the saved settings. Also clears or sets "Failing". */
export const POST = route({ perm: "settings.manage" }, async ({ user }) => {
  const c = await loadEmail();
  if (!c) throw notFound("Email isn't connected");
  if (!c.password) throw badRequest("The saved password can't be read any more (the server secret changed). Enter it again.", { field: "password" });
  try {
    await sendEmail({ ...c, password: c.password }, testEmail(user.email, (await appUrl()) ?? null));
  } catch (e) {
    const err = e instanceof EmailError ? e : new EmailError("The email couldn't be sent.", false);
    await recordEmailResult({ ok: false, message: err.message, permanent: err.permanent });
    throw badRequest(err.message, { reason: "email_check_failed" });
  }
  await recordEmailResult({ ok: true });
  return { ...emailView(await loadEmail()), test_sent_to: user.email };
});

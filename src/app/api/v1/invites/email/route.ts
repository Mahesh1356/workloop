import { z } from "zod";
import { badRequest, fromDbError } from "@/lib/api/errors";
import { route } from "@/lib/api/route";
import { appUrl } from "@/lib/server/app-url";
import { emailLayout } from "@/lib/server/email/layout";
import { EmailError, openMailer } from "@/lib/server/email/smtp";
import { loadEmail } from "@/lib/server/email/store";
import { newToken } from "@/lib/server/tokens";
import { MAX_INVITE_EMAILS, type InviteEmailResult } from "@/lib/shared/invite-email";
import { email } from "@/lib/shared/schemas";
import { inviteAccess, resolveInviteAccess } from "../_lib";

const createBody = inviteAccess.extend({
  emails: z.array(z.string().trim().pipe(email)).min(1).max(MAX_INVITE_EMAILS),
});

/** Create email-bound, single-use invitations and send each to its recipient. */
export const POST = route({ auth: "admin", perm: "people.manage", body: createBody, limit: "invite_email" }, async ({ db, body, user }) => {
  const access = await resolveInviteAccess(db, body);
  const base = await appUrl();
  if (!base) throw badRequest("Set the workspace site address before emailing invite links.");
  const connection = await loadEmail();
  if (!connection?.enabled) throw badRequest("Connect and enable the workspace email service in Settings before sending invitations.");
  if (!connection.password) throw badRequest("Enter the email server password again in Settings → Email.");

  const mailer = await openMailer({ ...connection, password: connection.password }).catch((error: unknown) => {
    throw badRequest(error instanceof EmailError ? error.message : "Couldn't reach the workspace email service.");
  });

  try {
    const invites = [...new Set(body.emails)].map((address) => {
      const { token, hash } = newToken();
      return { address, hash, link: `${base}/invite/${token}` };
    });
    const { error } = await db.from("invites").insert(invites.map(({ address, hash }) => ({
      ...access, email: address, token_hash: hash, created_by: user.id,
    })));
    if (error) throw fromDbError(error);

    const heading = "You've been invited to Workloop";
    const intro = "Accept your invitation to join the workspace. This link works once and expires in 7 days.";
    const results = await Promise.all(invites.map(async ({ address, link }): Promise<InviteEmailResult> => {
      try {
        await mailer.send({
          to: address,
          subject: heading,
          text: `${heading}\n\n${intro}\n\n${link}`,
          html: emailLayout({ preview: intro, heading, intro, button: { label: "Accept invitation", url: link }, footer: "A workspace admin invited you to join Workloop." }),
        });
        return { email: address, sent: true };
      } catch {
        return { email: address, sent: false, link };
      }
    }));
    return { results };
  } finally {
    mailer.close();
  }
});

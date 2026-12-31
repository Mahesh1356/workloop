import "server-only";
import { createServiceClient } from "@/lib/server/supabase";
import { siteBase } from "@/lib/server/notify/send";
import { normalizePrefs } from "@/lib/shared/notification-prefs";
import { digestEmail, type DigestItem } from "./digest-email";
import { EmailError, openMailer } from "./smtp";
import { loadEmail, recordEmailResult } from "./store";
import { unsubscribeLinks } from "./unsubscribe";
import { weeklyEmail, type WeeklyHighlights } from "./weekly-email";
import { track } from "@/lib/server/usage/track";

/**
 * Notification emails: group waiting notices into emails (public.email_digest_build),
 * then send the due ones through the workspace's email connection. Runs after each
 * change and from the scheduler. Never throws: a broken mail server must not break
 * the request or the chat notifications that run alongside.
 *
 * - A temporary problem (busy server, timeout) retries after 1, 5, 30 min and 2 h.
 * - A refused address affects only that person's email.
 * - A broken connection (wrong password, revoked key) marks it Failing, tells the
 *   admins and pauses: the email waits, without using up a try, until it's fixed.
 */
export async function flushEmail(limit = 20): Promise<number> {
  try {
    const conn = await loadEmail();
    if (!conn || !conn.enabled || conn.status !== "ok") return 0;
    const svc = createServiceClient();
    const built = await svc.rpc("email_digest_build", {});
    if (built.error) throw built.error;
    const { data, error } = await svc.rpc("email_digest_claim", { p_limit: limit });
    if (error) throw error;
    if (!data?.length) return 0;

    const result = (id: string, r: { ok?: boolean; error?: string; giveUp?: boolean; skipped?: boolean; requeue?: boolean }) =>
      svc.rpc("email_digest_result", {
        p_id: id,
        p_ok: !!r.ok,
        p_error: r.error ?? "",
        p_give_up: !!r.giveUp,
        p_skipped: !!r.skipped,
        p_requeue: !!r.requeue,
      });

    if (!conn.password) {
      // WORKLOOP_SECRET changed: the saved password can't be read.
      await Promise.all(data.map((d) => result(d.id, { requeue: true })));
      await recordEmailResult({ ok: false, message: "The saved password can't be read. Enter it again in Settings → Email.", permanent: true });
      return 0;
    }

    const base = await siteBase();
    let mailer: Awaited<ReturnType<typeof openMailer>> | null = null;
    let sent = 0;
    try {
      for (let i = 0; i < data.length; i++) {
        const d = data[i]!;
        const items = (d.items ?? []) as unknown as DigestItem[];
        if (!items.length || !d.email || !normalizePrefs(d.prefs).email) {
          await result(d.id, { skipped: true });
          continue;
        }
        try {
          mailer ??= await openMailer({ ...conn, password: conn.password });
          await mailer.send(digestEmail({ to: d.email, name: d.display_name, items, base, links: unsubscribeLinks(base, d.user_id) }));
          await result(d.id, { ok: true });
          sent++;
        } catch (e) {
          const err = e instanceof EmailError ? e : new EmailError(e instanceof Error ? e.message : "The email couldn't be sent.", false);
          if (err.recipient) {
            await result(d.id, { error: err.message, giveUp: true });
          } else if (err.permanent) {
            // The connection is broken: pause this one and everything after it.
            await Promise.all(data.slice(i).map((x) => result(x.id, { requeue: true })));
            await recordEmailResult({ ok: false, message: err.message, permanent: true });
            break;
          } else {
            await result(d.id, { error: err.message });
            // Reconnect for the next one: the server may have dropped us.
            mailer?.close();
            mailer = null;
          }
        }
      }
    } finally {
      mailer?.close();
    }
    if (sent) await recordEmailResult({ ok: true });
    if (sent) track({ event: "email_sent", source: "server", count: sent });
    return sent;
  } catch (e) {
    console.error("[email] sending failed:", e);
    return 0;
  }
}

/**
 * The Monday summary (WL-22) for people who see other people's numbers. The database picks
 * who is due (public.weekly_email_claim, once per person per week) and works the numbers
 * out as each person. Same rules as above: never throws, retries passing problems, pauses
 * when the connection is broken, gives up only on a refused address.
 */
export async function flushWeekly(limit = 20): Promise<number> {
  try {
    const conn = await loadEmail();
    if (!conn || !conn.enabled || conn.status !== "ok" || !conn.password) return 0;
    const svc = createServiceClient();
    const { data, error } = await svc.rpc("weekly_email_claim", { p_limit: limit });
    if (error) throw error;
    if (!data?.length) return 0;
    const result = (d: { user_id: string; week: string }, r: { ok?: boolean; error?: string; giveUp?: boolean; requeue?: boolean }) =>
      svc.rpc("weekly_email_result", {
        p_user: d.user_id, p_week: d.week, p_ok: !!r.ok, p_error: r.error ?? "", p_give_up: !!r.giveUp, p_requeue: !!r.requeue,
      });

    const base = await siteBase();
    let mailer: Awaited<ReturnType<typeof openMailer>> | null = null;
    let sent = 0;
    try {
      for (let i = 0; i < data.length; i++) {
        const d = data[i]!;
        try {
          mailer ??= await openMailer({ ...conn, password: conn.password });
          await mailer.send(weeklyEmail({ to: d.email, name: d.display_name, h: d.highlights as unknown as WeeklyHighlights, base, links: unsubscribeLinks(base, d.user_id) }));
          await result(d, { ok: true });
          sent++;
        } catch (e) {
          const err = e instanceof EmailError ? e : new EmailError(e instanceof Error ? e.message : "The email couldn't be sent.", false);
          if (err.recipient) {
            await result(d, { error: err.message, giveUp: true });
          } else if (err.permanent) {
            await Promise.all(data.slice(i).map((x) => result(x, { requeue: true })));
            await recordEmailResult({ ok: false, message: err.message, permanent: true });
            break;
          } else {
            await result(d, { error: err.message });
            mailer?.close();
            mailer = null;
          }
        }
      }
    } finally {
      mailer?.close();
    }
    if (sent) await recordEmailResult({ ok: true });
    if (sent) track({ event: "email_sent", source: "server", count: sent });
    return sent;
  } catch (e) {
    console.error("[email] weekly summary failed:", e);
    return 0;
  }
}

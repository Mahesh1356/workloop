"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ButtonSpinner } from "@/components/common/pending-button";
import { PendingDot } from "@/components/common/pending";
import { AlarmClock, ArrowRight, AtSign, Bell, BellOff, BellRing, CalendarClock, CheckCircle2, Eye, Hand, Laptop, Mail, MailX, MessageSquare, Monitor, MonitorSmartphone, Send, Smartphone, Sparkles, Trash2, UserRoundCheck, Volume2, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Section, SettingsPage } from "@/components/settings/settings-nav";
import { can } from "@/components/settings/roles-hooks";
import Link from "@/components/app/link";
import { useMe } from "@/lib/client/hooks";
import { ApiClientError, del, get, post } from "@/lib/client/api";
import { relativeTime } from "@/lib/shared/dates";
import { KIND_LABELS, NOTIFICATION_KINDS, type NotificationKind } from "@/lib/shared/notification-prefs";
import { cn } from "@/lib/utils";
import { getLocalSoundSetting, previewSound, setLocalSoundSetting, soundsEnabled } from "@/components/feedback/sounds";
import { prefersReducedMotion, signalItem } from "@/components/feedback/celebrate";
import { notifKeys, useNotificationPrefs, usePushInfo, useSaveNotificationPrefs, type PushInfo } from "./hooks";
import { currentSubscription, disablePush, enablePush, PushPermissionError, pushPermission, pushSupported } from "./push-client";

export function NotificationSettings() {
  return (
    <SettingsPage title="Notifications" description="How Workloop lets you know when something needs you.">
      <BrowserSection />
      <SoundSection />
      <KindsSection />
      <DueReminderSection />
      <EmailSection />
    </SettingsPage>
  );
}

/* ------------------------------------------------------------------ browser push */

function deviceLabel(ua: string | null): { label: string; mobile: boolean } {
  if (!ua) return { label: "Unknown browser", mobile: false };
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return { label: os ? `${browser} on ${os}` : browser, mobile: /Mobile|Android|iPhone|iPad/.test(ua) };
}

function useThisEndpoint(info: PushInfo | undefined) {
  const [endpoint, setEndpoint] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    currentSubscription()
      .then((s) => alive && setEndpoint(s?.endpoint ?? null))
      .catch(() => alive && setEndpoint(null));
    return () => {
      alive = false;
    };
  }, [info]);
  return endpoint;
}

const noopSubscribe = () => () => {};

function BrowserSection() {
  const qc = useQueryClient();
  const info = usePushInfo();
  const endpoint = useThisEndpoint(info.data);
  const supported = useSyncExternalStore(noopSubscribe, pushSupported, () => true);
  const [busy, setBusy] = useState<null | "on" | "off" | "test" | string>(null);
  // (this page renders only in the browser, after the app shell has loaded)
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">(() => pushPermission());

  const subs = info.data?.subscriptions ?? [];
  const thisOne = endpoint ? subs.find((s) => s.endpoint === endpoint) : undefined;
  const others = subs.filter((s) => s !== thisOne);
  const refresh = () => qc.invalidateQueries({ queryKey: notifKeys.push });

  const turnOn = async () => {
    if (!info.data?.publicKey) return;
    setBusy("on");
    try {
      await enablePush(info.data.publicKey);
      toast.success("Browser notifications are on for this device");
      await refresh();
    } catch (e) {
      toast.error(e instanceof PushPermissionError || e instanceof ApiClientError ? e.message : "Couldn't turn on notifications in this browser");
    } finally {
      setPerm(pushPermission());
      setBusy(null);
    }
  };
  const turnOff = async () => {
    setBusy("off");
    try {
      await disablePush();
      toast.success("Browser notifications are off for this device");
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't turn off");
    } finally {
      setBusy(null);
    }
  };
  const test = async () => {
    setBusy("test");
    try {
      const r = await post<{ sent: number; removed: number; failed: number; devices: number }>("/push/test");
      if (r.sent) toast.success(r.sent === 1 ? "Test notification sent" : `Test notification sent to ${r.sent} browsers`);
      else toast.error(r.removed ? "That browser is no longer subscribed. Turn notifications on again." : "Couldn't deliver the test notification");
      if (r.removed) await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't send a test");
    } finally {
      setBusy(null);
    }
  };
  const remove = async (id: string) => {
    setBusy(id);
    try {
      await del("/push/subscriptions", { id });
      toast.success("Device removed");
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't remove");
    } finally {
      setBusy(null);
    }
  };

  const configured = info.data?.configured;
  return (
    <Section
      icon={<MonitorSmartphone />}
      tone="blue"
      title="Browser notifications"
      description="Get a system notification when someone assigns or mentions you, even when Workloop is in a background tab."
      badge={thisOne ? <Badge variant="success" className="gap-1 font-normal"><CheckCircle2 className="size-3" /> On for this browser</Badge> : null}
    >
      <div className="py-4">
        {info.isLoading || endpoint === undefined ? (
          <Skeleton className="h-16 rounded-lg" />
        ) : configured === false ? (
          <Notice icon={<BellOff className="size-4" />} title="Browser notifications are not set up on this server">
            They need the server&apos;s WORKLOOP_SECRET, which isn&apos;t set. In-app notifications work without it.
          </Notice>
        ) : !supported ? (
          <Notice icon={<BellOff className="size-4" />} title="This browser can't show notifications">
            Try a recent Chrome, Edge, Firefox or Safari. On iPhone, add Workloop to your Home Screen first.
          </Notice>
        ) : perm === "denied" && !thisOne ? (
          <Notice icon={<BellOff className="size-4" />} title="Notifications are blocked for this site">
            Allow notifications in your browser&apos;s site settings (the icon next to the address bar), then come back and turn them on.
          </Notice>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", thisOne ? "tint border [--tint:var(--tone-green)]" : "bg-muted text-muted-foreground")}>
                {thisOne ? <BellRing className="size-4" /> : <BellOff className="size-4" />}
              </span>
              <div className="min-w-0">
                <div className="text-sm font-medium">{thisOne ? "This browser gets notifications" : "Off for this browser"}</div>
                <div className="text-xs text-muted-foreground">
                  {thisOne ? `${deviceLabel(thisOne.user_agent).label} · turned on ${relativeTime(thisOne.created_at)}` : "Your browser will ask for permission once."}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {thisOne ? (
                <>
                  <Button variant="outline" size="sm" onClick={test} disabled={!!busy}>
                    {busy === "test" ? <ButtonSpinner /> : <Send />} Send a test
                  </Button>
                  <Button variant="ghost" size="sm" onClick={turnOff} disabled={!!busy}>
                    {busy === "off" ? <ButtonSpinner /> : null} Turn off
                  </Button>
                </>
              ) : (
                <Button size="sm" onClick={turnOn} disabled={!!busy}>
                  {busy === "on" ? <ButtonSpinner /> : <BellRing />} Turn on for this browser
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
      {others.length ? (
        <div className="border-t py-3">
          <p className="mb-1 text-xs font-medium text-muted-foreground">Your other browsers</p>
          <ul className="divide-y">
            {others.map((s) => {
              const d = deviceLabel(s.user_agent);
              const Icon = d.mobile ? Smartphone : /mac|windows|linux/i.test(d.label) ? Laptop : Monitor;
              return (
                <li key={s.id} className="flex items-center gap-3 py-2">
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-ui">{d.label}</div>
                    <div className="text-2xs text-muted-foreground">
                      Added {relativeTime(s.created_at)}
                      {s.last_used_at ? ` · last notified ${relativeTime(s.last_used_at)}` : ""}
                    </div>
                  </div>
                  <Button variant="ghost" size="icon-sm" aria-label={`Remove ${d.label}`} onClick={() => remove(s.id)} disabled={!!busy}>
                    {busy === s.id ? <ButtonSpinner /> : <Trash2 />}
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {configured ? (
        <p className="border-t py-3 text-xs text-muted-foreground">
          These notifications use keys made from the server&apos;s WORKLOOP_SECRET. If an admin changes that secret, everyone has to turn browser notifications on again.
        </p>
      ) : null}
    </Section>
  );
}

function Notice({ icon, title, children, action }: { icon: React.ReactNode; title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed bg-muted/30 p-3">
      <div className="flex min-w-0 flex-1 basis-64 gap-3">
        <span className="mt-0.5 text-muted-foreground">{icon}</span>
        <div className="min-w-0">
          <div className="text-sm font-medium">{title}</div>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{children}</p>
        </div>
      </div>
      {action}
    </div>
  );
}

/* ------------------------------------------------------------------ sounds */

function SoundSection() {
  const prefs = useNotificationPrefs();
  const save = useSaveNotificationPrefs();
  const [local, setLocal] = useState<string | null>(() => getLocalSoundSetting());
  const on = soundsEnabled(local, prefs.data?.sounds);
  const reduced = useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(prefers-reduced-motion: reduce)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    prefersReducedMotion,
    () => false,
  );

  const toggle = (v: boolean) => {
    setLocalSoundSetting(v);
    setLocal(v ? "on" : "off");
    save.mutate({ sounds: v });
    if (v) previewSound("notify");
  };

  return (
    <Section icon={<Volume2 />} tone="violet" title="Sounds and motion" description="Short, soft sounds and small animations make Workloop feel live. Both stay subtle.">
      <div className="divide-y">
        <Row icon={<Volume2 className="size-4" />} title="Play sounds" hint="A soft chime for new notifications and a light tick when you mark a ticket done. Only plays while Workloop is on screen.">
          {prefs.isLoading ? (
            <Skeleton className="h-5 w-8 rounded-full" />
          ) : (
            <span className="flex items-center gap-2">
              <PendingDot show={save.isPending} />
              <Switch checked={on} onCheckedChange={toggle} aria-label="Play sounds" aria-busy={save.isPending || undefined} />
            </span>
          )}
        </Row>
        <div className="flex flex-wrap items-center gap-2 py-3 pl-7">
          <span className="text-xs text-muted-foreground">Preview:</span>
          <Button variant="outline" size="xs" onClick={() => previewSound("notify")}>Notification chime</Button>
          <Button variant="outline" size="xs" onClick={() => previewSound("done")}>Done tick</Button>
          <Button
            variant="outline"
            size="xs"
            onClick={() => signalItem("__preview__", "done")}
            disabled={reduced}
            title={reduced ? "Animations are off because your system asks for reduced motion" : undefined}
          >
            <Sparkles /> Done animation
          </Button>
        </div>
        <Row icon={<Sparkles className="size-4" />} title="Animations" hint="Tickets slide in when created, pulse when edited, settle when moved and get a small check when done.">
          <span className="text-xs text-muted-foreground">{reduced ? "Off: your system asks for reduced motion" : "On: follows your system's motion setting"}</span>
        </Row>
      </div>
    </Section>
  );
}

function Row({ icon, title, hint, children }: { icon: React.ReactNode; title: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground [&_svg]:size-4">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium">{title}</div>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{hint}</p>
      </div>
      <div className="shrink-0 pt-0.5">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ kinds */

/** One icon and colour per kind, so the list is easy to scan. */
const KIND_ICONS: Record<NotificationKind, { icon: React.ReactNode; tone: string }> = {
  assigned: { icon: <UserRoundCheck />, tone: "var(--tone-blue)" },
  mentioned: { icon: <AtSign />, tone: "var(--tone-violet)" },
  commented: { icon: <MessageSquare />, tone: "var(--tone-green)" },
  watched_changed: { icon: <Eye />, tone: "var(--tone-yellow)" },
  due_soon: { icon: <AlarmClock />, tone: "var(--tone-orange)" },
  approval: { icon: <Hand />, tone: "var(--tone-yellow)" },
  automation: { icon: <Workflow />, tone: "var(--tone-cyan)" },
};

function KindIcon({ kind }: { kind: NotificationKind }) {
  const k = KIND_ICONS[kind];
  return (
    <span className="tint flex size-8 shrink-0 items-center justify-center rounded-lg border [&_svg]:size-4" style={{ "--tint": k.tone } as React.CSSProperties}>
      {k.icon}
    </span>
  );
}

function KindsSection() {
  const prefs = useNotificationPrefs();
  const save = useSaveNotificationPrefs();
  return (
    <Section icon={<Bell />} tone="yellow" title="Notify me about" description="Your inbox always keeps everything. These choices control pop-ups, sounds and browser notifications.">
      <div className="divide-y">
        {NOTIFICATION_KINDS.map((k) => (
          <label key={k} className="flex cursor-pointer items-center gap-3 py-3">
            <KindIcon kind={k} />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{KIND_LABELS[k].label}</div>
              <p className="mt-0.5 text-xs text-muted-foreground">{KIND_LABELS[k].hint}</p>
            </div>
            {prefs.isLoading ? (
              <Skeleton className="h-5 w-8 rounded-full" />
            ) : (
              <span className="flex items-center gap-2">
                <PendingDot show={save.isPending && !!save.variables?.kinds && k in save.variables.kinds} />
                <Switch checked={prefs.data?.kinds[k] ?? true} onCheckedChange={(v) => save.mutate({ kinds: { [k]: v } })} aria-label={KIND_LABELS[k].label} />
              </span>
            )}
          </label>
        ))}
      </div>
    </Section>
  );
}

const REMIND_DAYS = [0, 1, 2, 3, 5, 7];

/** My own due date reminders (off until I turn them on). Projects can also add the template flow. */
function DueReminderSection() {
  const prefs = useNotificationPrefs();
  const save = useSaveNotificationPrefs();
  const dr = prefs.data?.dueReminder ?? { on: false, days: 1 };
  return (
    <Section icon={<CalendarClock />} tone="orange" title="Due date reminders" description="A notice for tickets assigned to you that are due soon. Checked every few minutes, sent once per ticket.">
      <label className="flex cursor-pointer items-center gap-3 py-1">
        <KindIcon kind="due_soon" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium">Remind me before my tickets are due</div>
          <p className="mt-0.5 text-xs text-muted-foreground">Only tickets that are not done yet.</p>
        </div>
        {prefs.isLoading ? (
          <Skeleton className="h-5 w-8 rounded-full" />
        ) : (
          <span className="flex items-center gap-2">
            <PendingDot show={save.isPending && !!save.variables?.due_reminder} />
            <Switch checked={dr.on} onCheckedChange={(v) => save.mutate({ due_reminder: { on: v, days: dr.days } })} aria-label="Remind me before my tickets are due" />
          </span>
        )}
      </label>
      {dr.on ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t pt-3">
          <span className="mr-1 text-xs text-muted-foreground">When</span>
          {REMIND_DAYS.map((d) => (
            <Button key={d} size="sm" variant={dr.days === d ? "default" : "outline"} className="h-7 px-2.5 text-xs" onClick={() => save.mutate({ due_reminder: { on: true, days: d } })}>
              {d === 0 ? "On the day" : d === 1 ? "1 day before" : `${d} days before`}
            </Button>
          ))}
        </div>
      ) : null}
    </Section>
  );
}

type EmailStatus = { connected: boolean; enabled?: boolean; status?: "ok" | "failing" };

/** Which notices come by email. Also where people turn emails back on after unsubscribing. */
function EmailSection() {
  const prefs = useNotificationPrefs();
  const save = useSaveNotificationPrefs();
  const status = useQuery({ queryKey: ["email-status"], queryFn: ({ signal }) => get<EmailStatus>("/email", signal) });
  const on = prefs.data?.email ?? true;
  const ready = status.data?.connected && status.data.enabled;
  // Only people who can manage settings can open Settings › Email, so only they get the button.
  const { data: me } = useMe();
  const canSetUp = can(me, "settings.manage");
  // The Monday summary goes to people whose role sees other people's numbers (WL-22).
  const getsWeekly = can(me, "dashboard.view") && ["analytics.people_all", "analytics.people_teams", "analytics.people_projects"].some((p) => can(me, p));
  return (
    <Section
      icon={<Mail />}
      tone="cyan"
      title="Email"
      description="Notices you haven't seen in the app, grouped into one email every few minutes. If you read them in the app first, no email is sent."
    >
      {status.isLoading || prefs.isLoading ? (
        <div className="py-4">
          <Skeleton className="h-12 rounded-lg" />
        </div>
      ) : !ready ? (
        <div className="py-4">
          <Notice
            icon={<MailX className="size-4" />}
            title="Email isn't set up on this workspace"
            action={
              canSetUp ? (
                <Button size="sm" variant="outline" asChild>
                  <Link href="/settings/email">Set up email <ArrowRight /></Link>
                </Button>
              ) : null
            }
          >
            {canSetUp
              ? "Connect an email account in Settings → Email. Until then, notifications show only in the app and the browser."
              : "An admin connects an email account in Settings → Email. Until then, notifications show only in the app and the browser."}
          </Notice>
        </div>
      ) : (
        <div className="divide-y">
          <label className="flex cursor-pointer items-center gap-3 py-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground [&_svg]:size-4"><Mail /></span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">Email me</div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {on ? "Every email has an unsubscribe link at the bottom." : "Emails are off. Turn them on to get emails again and choose which ones."}
              </p>
            </div>
            <span className="flex items-center gap-2">
              <PendingDot show={save.isPending && save.variables?.email !== undefined} />
              <Switch checked={on} onCheckedChange={(v) => save.mutate({ email: v })} aria-label="Email me" />
            </span>
          </label>
          {on
            ? NOTIFICATION_KINDS.map((k) => (
                <label key={k} className="flex cursor-pointer items-center gap-3 py-3 pl-11">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm">{KIND_LABELS[k].label}</div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{KIND_LABELS[k].hint}</p>
                  </div>
                  <span className="flex items-center gap-2">
                    <PendingDot show={save.isPending && !!save.variables?.email_kinds && k in save.variables.email_kinds} />
                    <Switch
                      checked={prefs.data?.emailKinds?.[k] ?? true}
                      onCheckedChange={(v) => save.mutate({ email_kinds: { [k]: v } })}
                      aria-label={`Email: ${KIND_LABELS[k].label}`}
                    />
                  </span>
                </label>
              ))
            : null}
          {on && getsWeekly ? (
            <label className="flex cursor-pointer items-center gap-3 py-3 pl-11">
              <div className="min-w-0 flex-1">
                <div className="text-sm">Weekly summary</div>
                <p className="mt-0.5 text-xs text-muted-foreground">On Mondays: last week’s numbers from your dashboard, projects that are slipping and the oldest overdue tickets</p>
              </div>
              <span className="flex items-center gap-2">
                <PendingDot show={save.isPending && save.variables?.weekly !== undefined} />
                <Switch checked={prefs.data?.weekly ?? true} onCheckedChange={(v) => save.mutate({ weekly: v })} aria-label="Email: Weekly summary" />
              </span>
            </label>
          ) : null}
        </div>
      )}
    </Section>
  );
}

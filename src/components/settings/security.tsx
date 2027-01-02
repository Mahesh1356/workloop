"use client";

import Link from "@/components/app/link";
import { useState, type CSSProperties, type ReactNode } from "react";
import { toast } from "sonner";
import { AlertTriangle, Hourglass, KeyRound, Lock, Server, ShieldAlert, ShieldCheck, Smartphone, Timer } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { PendingDot } from "@/components/common/pending";
import { Skeleton } from "@/components/ui/skeleton";
import { MeterCard } from "@/components/common/meter-card";
import { UserAvatar } from "@/components/common/user-avatar";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useMe } from "@/lib/client/hooks";
import { useAdminPeople, useWorkspaceSettings } from "./hooks";
import { Section, SettingsPage } from "./settings-nav";
import { useSaveSettings } from "./general";

export function SecuritySettings() {
  const { data: s } = useWorkspaceSettings();
  const { data: me } = useMe();
  const { data: people } = useAdminPeople();
  const save = useSaveSettings();
  const [confirm, setConfirm] = useState<boolean | null>(null);
  const owner = me?.user.workspace_role === "owner";
  const hasMfa = !!me?.user.hasMfa;
  const aal2 = me?.user.aal === "aal2";
  const active = (people ?? []).filter((p) => !p.deactivated_at);
  const without = active.filter((p) => !p.mfa_enabled);
  const covered = active.length - without.length;
  const pct = active.length ? Math.round((covered / active.length) * 100) : 0;

  const apply = (on: boolean) =>
    s &&
    save.mutate(
      { version: s.version, require_mfa: on },
      { onSuccess: () => toast.success(on ? "Two-step sign-in is now required" : "Two-step sign-in is optional again", { description: on ? "People without it will set it up at their next visit." : undefined }) },
    );

  return (
    <SettingsPage title="Security" description="How people sign in to your workspace.">
      <Section icon={<Smartphone />} tone="green" title="Two-step sign-in" description="A 6-digit code from an authenticator app, on top of the password.">
        {!s || !me ? (
          <div className="space-y-3 py-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-16 w-full" /></div>
        ) : (
          <div className="space-y-3 py-4">
            {/* Who uses it today: the same tile as Storage. */}
            <MeterCard
              testId="mfa-coverage"
              icon={s.require_mfa ? <ShieldCheck /> : <ShieldAlert />}
              label="People using two-step sign-in"
              pill={s.require_mfa ? "Required" : "Optional"}
              pillTone={s.require_mfa ? "good" : "warn"}
              value={people ? covered : "–"}
              of={people ? `of ${active.length} ${active.length === 1 ? "person" : "people"}` : undefined}
              pct={pct}
              color={`var(--tone-${pct === 100 ? "green" : pct >= 50 ? "yellow" : "red"})`}
              barLabel="People using two-step sign-in"
            >
              {!people ? null : without.length ? (
                <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                  <span className="flex shrink-0 -space-x-1.5">
                    {without.slice(0, 5).map((p) => (
                      <span key={p.user_id} title={p.display_name}><UserAvatar user={p} size="xs" className="ring-2 ring-background" /></span>
                    ))}
                  </span>
                  <span className="truncate">
                    Not set up yet: {without.slice(0, 3).map((p) => p.display_name).join(", ")}
                    {without.length > 3 ? ` and ${without.length - 3} more` : ""}
                  </span>
                </div>
              ) : (
                <p className="text-xs text-success">Everyone has it set up.</p>
              )}
            </MeterCard>

            {/* The rule */}
            <div className="rounded-xl border bg-background p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 gap-3">
                  <span className="wl-tile mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg [--tint:var(--tone-violet)]"><Lock className="size-4" /></span>
                  <div className="min-w-0">
                    <label htmlFor="sec-mfa" className="text-sm font-medium">Require two-step sign-in for everyone</label>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      People who haven&apos;t set it up are asked to do so before they can continue. Only the owner can change this, right after confirming their own code.
                    </p>
                  </div>
                </div>
                <span className="flex shrink-0 items-center gap-2">
                  <PendingDot show={save.isPending} />
                  <Switch id="sec-mfa" checked={s.require_mfa} disabled={!owner || !aal2 || save.isPending} aria-busy={save.isPending || undefined} onCheckedChange={(v) => setConfirm(v)} />
                </span>
              </div>
              {owner && !hasMfa ? (
                <Blocker icon={<KeyRound />} title="Set up two-step sign-in for yourself first" text="You can only require it for others once your own account uses it." href="/settings/profile#two-step" action="Set up" />
              ) : owner && !aal2 ? (
                <Blocker icon={<ShieldCheck />} title="Confirm it's you" text="Enter a code from your authenticator app to change this setting." href="/sign-in/two-step?next=/settings/security" action="Enter code" />
              ) : !owner ? (
                <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">Only the workspace owner can change this rule.</p>
              ) : null}
            </div>
          </div>
        )}
      </Section>

      <Section icon={<KeyRound />} tone="blue" title="Passwords and sessions" description="Built-in protections that are always on.">
        <ul className="divide-y text-sm">
          {([
            ["Sign-in attempts are limited", "5 tries per 15 minutes per address and per email.", Timer, "orange"],
            ["Invites expire", "Invite links work once and stop working after 7 days.", Hourglass, "yellow"],
            ["Sessions stay on the server", "Sign-in cookies are httpOnly; the browser never sees a database key.", Server, "cyan"],
            ["Every change is checked twice", "Permissions are enforced by the API and again by the database.", ShieldCheck, "green"],
          ] as const).map(([t, d, Icon, tone]) => (
            <li key={t} className="flex items-start gap-3 py-3">
              <span className="wl-tile flex size-7 shrink-0 items-center justify-center rounded-lg" style={{ ["--tint" as string]: `var(--tone-${tone})` }}><Icon className="size-3.5" /></span>
              <div><p className="font-medium">{t}</p><p className="text-xs text-muted-foreground">{d}</p></div>
            </li>
          ))}
        </ul>
      </Section>

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              {confirm ? <ShieldCheck className="size-5 text-success" /> : <AlertTriangle className="size-5 text-warning" />}
              {confirm ? "Require two-step sign-in?" : "Make two-step sign-in optional?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm
                ? `${without.length ? `${without.length} ${without.length === 1 ? "person needs" : "people need"} to set it up before they can keep working. ` : ""}Everyone else won't notice a change.`
                : "People can turn two-step sign-in off for their own account. Accounts are easier to break into with only a password."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirm !== null && apply(confirm)}>{confirm ? "Require it" : "Make optional"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsPage>
  );
}

function tone(name: string): CSSProperties {
  return { "--tint": `var(--tone-${name})` } as CSSProperties;
}

/** Why the switch is locked, with the one step that unlocks it. */
function Blocker({ icon, title, text, href, action }: { icon: ReactNode; title: string; text: string; href: string; action: string }) {
  return (
    <div className="tint mt-3 flex flex-wrap items-center gap-3 rounded-xl border p-3 sm:flex-nowrap" style={tone("yellow")}>
      <span className="shrink-0 [&_svg]:size-4">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium">{title}</p>
        <p className="text-xs opacity-80">{text}</p>
      </div>
      <Button asChild size="sm" variant="tinted" className="shrink-0" style={tone("yellow")}><Link href={href}>{action}</Link></Button>
    </div>
  );
}

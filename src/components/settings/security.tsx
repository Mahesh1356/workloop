"use client";

import Link from "@/components/app/link";
import { useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { PendingDot } from "@/components/common/pending";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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

  const apply = (on: boolean) =>
    s &&
    save.mutate(
      { version: s.version, require_mfa: on },
      { onSuccess: () => toast.success(on ? "Two-step sign-in is now required" : "Two-step sign-in is optional again", { description: on ? "People without it will set it up at their next visit." : undefined }) },
    );

  return (
    <SettingsPage title="Security" description="How people sign in to your workspace.">
      <Section title="Two-step sign-in" description="A 6-digit code from an authenticator app, on top of the password.">
        {!s || !me ? (
          <div className="py-4"><Skeleton className="h-12 w-full" /></div>
        ) : (
          <div className="divide-y">
            <div className="flex items-start justify-between gap-4 py-4">
              <div className="flex min-w-0 gap-3">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"><Lock className="size-4" /></span>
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
              <Alert className="my-4">
                <KeyRound />
                <AlertTitle>Set up two-step sign-in for yourself first</AlertTitle>
                <AlertDescription>
                  <p>You can only require it for others once your own account uses it.</p>
                  <Button asChild size="sm" variant="outline" className="mt-2"><Link href="/settings/profile#two-step">Set up two-step sign-in</Link></Button>
                </AlertDescription>
              </Alert>
            ) : owner && !aal2 ? (
              <Alert className="my-4">
                <ShieldCheck />
                <AlertTitle>Confirm it&apos;s you</AlertTitle>
                <AlertDescription>
                  <p>Enter a code from your authenticator app to change this setting.</p>
                  <Button asChild size="sm" variant="outline" className="mt-2"><Link href="/sign-in/two-step?next=/settings/security">Enter code</Link></Button>
                </AlertDescription>
              </Alert>
            ) : !owner ? (
              <p className="py-3 text-xs text-muted-foreground">Only the workspace owner can change this rule.</p>
            ) : null}
            {people ? (
              <div className="py-4">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">People using two-step sign-in</span>
                  <span className="font-medium tabular-nums">{active.length - without.length} of {active.length}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${active.length ? ((active.length - without.length) / active.length) * 100 : 0}%` }} />
                </div>
                {without.length && without.length <= 8 ? (
                  <p className="mt-2 text-xs text-muted-foreground">Not yet: {without.map((p) => p.display_name).join(", ")}</p>
                ) : null}
              </div>
            ) : null}
          </div>
        )}
      </Section>

      <Section title="Passwords and sessions" description="Built-in protections that are always on.">
        <ul className="divide-y text-sm">
          {[
            ["Sign-in attempts are limited", "5 tries per 15 minutes per address and per email."],
            ["Invites expire", "Invite links work once and stop working after 7 days."],
            ["Sessions stay on the server", "Sign-in cookies are httpOnly; the browser never sees a database key."],
            ["Every change is checked twice", "Permissions are enforced by the API and again by the database."],
          ].map(([t, d]) => (
            <li key={t} className="flex items-start gap-3 py-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div><p className="font-medium">{t}</p><p className="text-xs text-muted-foreground">{d}</p></div>
            </li>
          ))}
        </ul>
      </Section>

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              {confirm ? <ShieldCheck className="size-5 text-emerald-600" /> : <AlertTriangle className="size-5 text-amber-600" />}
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

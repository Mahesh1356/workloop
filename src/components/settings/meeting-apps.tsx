"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppCardGridSkeleton } from "@/components/app/skeletons";
import { PendingButton } from "@/components/common/pending-button";
import { AppCard, AppPanel, type CardStatus } from "@/components/integrations/app-cards";
import { CopyField } from "@/components/integrations/copy-field";
import { SettingsPage } from "@/components/settings/settings-nav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { errorText } from "@/lib/client/action-toast";
import { get, patch } from "@/lib/client/api";
import { PROVIDER_NAME, type MeetingProvider } from "@/lib/shared/meetings";

type AppView = { provider: MeetingProvider; enabled: boolean; client_id: string | null; tenant_id: string | null; has_secret: boolean; version: number; redirect_uri: string };
const KEY = ["calendar-apps"];

const STEPS: Record<MeetingProvider, ReactNode[]> = {
  google: [
    <>Open <b>console.cloud.google.com</b>, create a project, and under <b>APIs &amp; Services → Library</b> enable the <b>Google Calendar API</b>.</>,
    <>Set up the <b>OAuth consent screen</b> (Google Auth Platform). If your company uses Google Workspace, choose <b>Internal</b>. With <b>External</b>, add your team as test users while testing.</>,
    <>Under <b>Data access</b>, add the scope <code className="font-mono text-xs break-all">https://www.googleapis.com/auth/calendar.events.owned</code>.</>,
    <>Create a client: <b>Clients → Create client → Web application</b>. Paste the address below under <b>Authorized redirect URIs</b>.</>,
    <>Copy the <b>Client ID</b> and <b>Client secret</b> here, save, and turn the switch on.</>,
  ],
  microsoft: [
    <>Open <b>entra.microsoft.com</b> → <b>App registrations → New registration</b>. Name it Workloop.</>,
    <>Under <b>Redirect URI</b> choose <b>Web</b> and paste the address below, then <b>Register</b>.</>,
    <>Copy the <b>Application (client) ID</b> and <b>Directory (tenant) ID</b> from the overview.</>,
    <>Under <b>API permissions → Add → Microsoft Graph → Delegated</b>, add <b>Calendars.ReadWrite</b>, <b>offline_access</b>, <b>openid</b>, <b>email</b> and <b>profile</b>. Some companies need an admin to press <b>Grant admin consent</b>.</>,
    <>Under <b>Certificates &amp; secrets → New client secret</b>, copy its <b>Value</b>. Paste everything here, save, and turn the switch on.</>,
  ],
};

/** Settings › Meetings: the workspace's own Google and Microsoft apps, so people can connect their accounts. */
export function MeetingAppsAdmin() {
  const q = useQuery({ queryKey: KEY, queryFn: ({ signal }) => get<{ apps: AppView[] }>("/admin/calendar-apps", signal) });
  return (
    <SettingsPage title="Meetings" description="Let people schedule Google Meet and Microsoft Teams meetings from the Calendar. Each uses your own app at Google or Microsoft; after you turn one on, everyone connects their own account.">
      {q.isPending ? <AppCardGridSkeleton count={2} /> : q.error ? <p className="text-sm text-destructive">{errorText(q.error, "Couldn't load these settings.")}</p> : (
        <ul className="grid gap-3 sm:grid-cols-2">{q.data.apps.map((a) => <ProviderCard key={a.provider} app={a} />)}</ul>
      )}
    </SettingsPage>
  );
}

function ProviderCard({ app }: { app: AppView }) {
  const qc = useQueryClient();
  const p = app.provider;
  const [open, setOpen] = useState(false);
  const [clientId, setClientId] = useState(app.client_id ?? "");
  const [tenant, setTenant] = useState(app.tenant_id ?? "");
  const [secret, setSecret] = useState("");
  const save = useMutation({
    mutationFn: (b: Record<string, unknown>) => patch<{ apps: AppView[] }>(`/admin/calendar-apps/${p}`, { version: app.version, ...b }),
    onSuccess: (r, b) => {
      qc.setQueryData(KEY, r);
      void qc.invalidateQueries({ queryKey: ["calendar"] });
      setSecret("");
      toast.success(b.enabled === true ? "Turned on" : b.enabled === false ? "Turned off" : "Saved");
    },
    onError: (e) => toast.error(errorText(e, "Couldn't save")),
  });
  const ready = !!app.client_id && app.has_secret;
  const status: CardStatus = app.enabled ? { label: "On", tone: "on" } : ready ? { label: "Off, ready to turn on", tone: "off" } : { label: "Not set up", tone: "off" };
  const toggle = <Switch aria-label={`${PROVIDER_NAME[p]} on or off`} checked={app.enabled} disabled={save.isPending || (!ready && !app.enabled)} onCheckedChange={(enabled) => save.mutate({ enabled })} />;
  const card = { brand: p === "google" ? ("google_meet" as const) : ("teams" as const), name: PROVIDER_NAME[p], status, text: p === "google" ? "Meetings with a Google Meet link, made in the organizer's Google Calendar." : "Meetings with a Teams link, made in the organizer's Outlook calendar. Needs work or school accounts." };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({ client_id: clientId.trim(), ...(secret.trim() ? { client_secret: secret.trim() } : {}), ...(p === "microsoft" ? { tenant_id: tenant.trim() || null } : {}) });
  };
  return (
    <>
      <AppCard {...card} testId={`meeting-app-${p}`} onOpen={() => setOpen(true)} action={<span className="flex items-center gap-2"><Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setOpen(true)}>{ready ? "Manage" : "Set up"}</Button>{toggle}</span>} />
      <AppPanel {...card} open={open} onClose={() => setOpen(false)} aside={toggle} testId={`meeting-app-panel-${p}`}>
        <ol className="space-y-2 text-ui">
          {STEPS[p].map((s, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-2xs font-medium">{i + 1}</span>
              <div className="min-w-0 flex-1">{s}</div>
            </li>
          ))}
        </ol>
        <div>
          <p className="mb-1 text-xs text-muted-foreground">Redirect address</p>
          <CopyField value={app.redirect_uri} label="Redirect address" />
        </div>
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor={`${p}-client`}>{p === "google" ? "Client ID" : "Application (client) ID"}</Label>
            <Input id={`${p}-client`} value={clientId} onChange={(e) => setClientId(e.target.value)} className="font-mono" autoComplete="off" spellCheck={false} />
          </div>
          {p === "microsoft" ? (
            <div className="grid gap-2">
              <Label htmlFor="ms-tenant">Directory (tenant) ID</Label>
              <Input id="ms-tenant" value={tenant} onChange={(e) => setTenant(e.target.value)} className="font-mono" autoComplete="off" spellCheck={false} />
              <p className="text-xs text-muted-foreground">Leave empty only if you registered the app for accounts in any organization.</p>
            </div>
          ) : null}
          <div className="grid gap-2">
            <Label htmlFor={`${p}-secret`}>Client secret {app.has_secret ? <span className="font-normal text-muted-foreground">(saved; paste a new one to replace it)</span> : null}</Label>
            <Input id={`${p}-secret`} type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={app.has_secret ? "••••••••" : undefined} autoComplete="off" />
          </div>
          <PendingButton type="submit" size="sm" className="justify-self-end" pending={save.isPending} disabled={!clientId.trim() || (!secret.trim() && !app.has_secret)}>Save</PendingButton>
        </form>
      </AppPanel>
    </>
  );
}

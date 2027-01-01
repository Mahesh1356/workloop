"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppCardGridSkeleton } from "@/components/app/skeletons";
import { PendingButton } from "@/components/common/pending-button";
import { AppCard, AppPanel, type CardStatus } from "@/components/integrations/app-cards";
import { CopyField } from "@/components/integrations/copy-field";
import { SettingsPage } from "@/components/settings/settings-nav";
import { AlertTriangle, Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { errorText } from "@/lib/client/action-toast";
import { get, patch } from "@/lib/client/api";
import { PROVIDER_NAME, type MeetingProvider } from "@/lib/shared/meetings";

type AppView = {
  provider: MeetingProvider;
  enabled: boolean;
  client_id: string | null;
  tenant_id: string | null;
  has_secret: boolean;
  version: number;
  redirect_uri: string;
  org_enabled: boolean;
  service_account_email: string | null;
  org_domains: string[];
  sync: { members: number; company: number; problems: number };
};
// v2: answers saved in the browser before calendar sync have no sync counts or company fields.
const KEY = ["calendar-apps", 2];
const BRAND = { google: "google_meet", microsoft: "teams", zoom: "zoom" } as const;
/** Leaves the app for the provider's admin approval page; it sends the admin back here. */
const consentUrl = (p: "microsoft") => `/api/v1/admin/calendar-apps/${p}/consent`;
const code = (s: string) => <code className="font-mono text-xs break-all">{s}</code>;

const STEPS: Record<MeetingProvider, ReactNode[]> = {
  google: [
    <>
      Open <b>console.cloud.google.com</b>, create a project, and under <b>APIs &amp; Services → Library</b> enable the <b>Google Calendar API</b>.
    </>,
    <>
      Set up the <b>OAuth consent screen</b> (Google Auth Platform). If your company uses Google Workspace, choose <b>Internal</b>. With <b>External</b>, add
      your team as test users while testing.
    </>,
    <>
      Under <b>Data access</b>, add the scopes {code("https://www.googleapis.com/auth/calendar.events.owned")} and{" "}
      {code("https://www.googleapis.com/auth/calendar.events.readonly")}.
    </>,
    <>
      Create a client: <b>Clients → Create client → Web application</b>. Paste the address below under <b>Authorized redirect URIs</b>.
    </>,
    <>
      Copy the <b>Client ID</b> and <b>Client secret</b> here, save, and turn the switch on.
    </>,
  ],
  microsoft: [
    <>
      Open <b>entra.microsoft.com</b> → <b>App registrations → New registration</b>. Name it Workloop.
    </>,
    <>
      Under <b>Redirect URI</b> choose <b>Web</b> and paste the address below, then <b>Register</b>.
    </>,
    <>
      Copy the <b>Application (client) ID</b> and <b>Directory (tenant) ID</b> from the overview.
    </>,
    <>
      Under <b>API permissions → Add → Microsoft Graph → Delegated</b>, add <b>Calendars.ReadWrite</b>, <b>offline_access</b>, <b>openid</b>, <b>email</b> and{" "}
      <b>profile</b>. Some companies need an admin to press <b>Grant admin consent</b>.
    </>,
    <>
      Under <b>Certificates &amp; secrets → New client secret</b>, copy its <b>Value</b>. Paste everything here, save, and turn the switch on.
    </>,
  ],
  zoom: [
    <>
      Open <b>marketplace.zoom.us</b> → <b>Develop → Build App</b>, and choose <b>General App</b> (user-managed).
    </>,
    <>
      Under <b>Basic Information → OAuth Information</b>, paste the address below as the <b>OAuth Redirect URL</b> and add it to the <b>allow list</b>.
    </>,
    <>
      Under <b>Scopes</b>, add {code("meeting:write:meeting")}, {code("meeting:delete:meeting")} and {code("user:read:user")}.
    </>,
    <>
      Copy the <b>Client ID</b> and <b>Client Secret</b> here, save, and turn the switch on. Share the app with your team under <b>Local Test</b>, or publish it
      for your account.
    </>,
  ],
};

const TEXT: Record<MeetingProvider, string> = {
  google: "Schedule Google Meet meetings and show everyone's Google Calendar meetings.",
  microsoft: "Schedule Teams meetings and show everyone's Outlook meetings. Work or school accounts.",
  zoom: "Schedule Zoom meetings. Invitations go out from the organizer's Google or Outlook calendar.",
};

/** Settings › Meetings: the workspace's own Google, Microsoft and Zoom apps, and company-wide calendar access. */
export function MeetingAppsAdmin() {
  const q = useQuery({ queryKey: KEY, queryFn: ({ signal }) => get<{ apps: AppView[] }>("/admin/calendar-apps", signal) });
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const org = params.get("org");
  const problem = params.get("connect_error");
  const qc = useQueryClient();
  useEffect(() => {
    if (!org && !problem) return;
    if (problem) toast.error("Company-wide access isn't on", { id: "calendar-org", description: problem.slice(0, 300) });
    else toast.success("Company-wide access is on", { id: "calendar-org", description: "Everyone's meetings show on the Calendar within a few minutes." });
    void qc.invalidateQueries({ queryKey: KEY });
    router.replace(pathname, { scroll: false });
  }, [org, problem, router, pathname, qc]);
  return (
    <SettingsPage
      title="Meetings"
      description="Let people schedule Google Meet, Microsoft Teams and Zoom meetings, and show everyone's meetings on the Calendar. Each uses your own app at Google, Microsoft or Zoom."
    >
      {q.isPending ? (
        <AppCardGridSkeleton count={3} />
      ) : q.error ? (
        <p className="text-sm text-destructive">{errorText(q.error, "Couldn't load these settings.")}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {q.data.apps.map((a) => (
            <ProviderCard key={a.provider} app={a} />
          ))}
        </ul>
      )}
    </SettingsPage>
  );
}

function useSave(p: MeetingProvider, version: number, onSaved?: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: Record<string, unknown>) => patch<{ apps: AppView[] }>(`/admin/calendar-apps/${p}`, { version, ...b }),
    onSuccess: (r, b) => {
      qc.setQueryData(KEY, r);
      void qc.invalidateQueries({ queryKey: ["calendar"] });
      onSaved?.();
      const on = b.enabled ?? b.org_enabled;
      toast.success(on === true ? "Turned on" : on === false ? "Turned off" : "Saved");
    },
    onError: (e) => toast.error(errorText(e, "Couldn't save")),
  });
}

function ProviderCard({ app }: { app: AppView }) {
  const p = app.provider;
  const [open, setOpen] = useState(false);
  const [clientId, setClientId] = useState(app.client_id ?? "");
  const [tenant, setTenant] = useState(app.tenant_id ?? "");
  const [secret, setSecret] = useState("");
  const save = useSave(p, app.version, () => setSecret(""));
  const ready = !!app.client_id && app.has_secret;
  const status: CardStatus = app.enabled
    ? { label: app.org_enabled ? "On, company-wide" : "On", tone: "on" }
    : ready
      ? { label: "Off, ready to turn on", tone: "off" }
      : { label: "Not set up", tone: "off" };
  const toggle = (
    <Switch
      aria-label={`${PROVIDER_NAME[p]} on or off`}
      checked={app.enabled}
      disabled={save.isPending || (!ready && !app.enabled)}
      onCheckedChange={(enabled) => save.mutate({ enabled })}
    />
  );
  const card = { brand: BRAND[p], name: PROVIDER_NAME[p], status, text: TEXT[p] };
  const companyOn = p === "microsoft" ? app.org_enabled : p === "google" ? !!app.service_account_email && (app.org_domains ?? []).length > 0 : false;
  const members = app.sync?.members ?? 0;
  const problems = app.sync?.problems ?? 0;
  const features: { label: string; on: boolean }[] =
    p === "zoom"
      ? [{ label: "Zoom meetings", on: app.enabled }]
      : [
          { label: p === "google" ? "Meet links" : "Teams links", on: app.enabled },
          { label: "Calendar sync", on: app.enabled && members > 0 },
          { label: "Company-wide", on: companyOn },
        ];
  const badges = features.map((f) => (
    <Badge key={f.label} variant="outline" className="h-5 gap-1 px-1.5 text-2xs font-normal">
      {f.on ? <Check className="size-3 text-success" aria-label="on" /> : null}
      {f.label}
    </Badge>
  ));
  const summary =
    p !== "zoom" && (members || problems) ? (
      <>
        {members ? <span className="text-foreground">{members === 1 ? "1 calendar showing" : `${members} calendars showing`}</span> : null}
        {problems ? (
          <span className="inline-flex items-center gap-1 text-warning">
            <AlertTriangle className="size-3" aria-hidden /> {problems === 1 ? "1 can't be read" : `${problems} can't be read`}
          </span>
        ) : null}
      </>
    ) : null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({
      client_id: clientId.trim(),
      ...(secret.trim() ? { client_secret: secret.trim() } : {}),
      ...(p === "microsoft" ? { tenant_id: tenant.trim() || null } : {}),
    });
  };
  return (
    <>
      <AppCard
        {...card}
        testId={`meeting-app-${p}`}
        badges={badges}
        summary={summary}
        onOpen={() => setOpen(true)}
        action={
          <span className="flex items-center gap-2">
            {ready ? (
              <>
                <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setOpen(true)}>
                  Manage
                </Button>
                {toggle}
              </>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
                Set up
              </Button>
            )}
          </span>
        }
      />
      <AppPanel {...card} open={open} onClose={() => setOpen(false)} aside={toggle} testId={`meeting-app-panel-${p}`}>
        <Steps steps={STEPS[p]} />
        <div>
          <p className="mb-1 text-xs text-muted-foreground">Redirect address</p>
          <CopyField value={app.redirect_uri} label="Redirect address" />
        </div>
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor={`${p}-client`}>{p === "microsoft" ? "Application (client) ID" : "Client ID"}</Label>
            <Input
              id={`${p}-client`}
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="font-mono"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          {p === "microsoft" ? (
            <div className="grid gap-2">
              <Label htmlFor="ms-tenant">Directory (tenant) ID</Label>
              <Input id="ms-tenant" value={tenant} onChange={(e) => setTenant(e.target.value)} className="font-mono" autoComplete="off" spellCheck={false} />
              <p className="text-xs text-muted-foreground">
                Needed for company-wide access. Leave empty only if you registered the app for accounts in any organization.
              </p>
            </div>
          ) : null}
          <div className="grid gap-2">
            <Label htmlFor={`${p}-secret`}>
              Client secret {app.has_secret ? <span className="font-normal text-muted-foreground">(saved; paste a new one to replace it)</span> : null}
            </Label>
            <Input
              id={`${p}-secret`}
              type="password"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder={app.has_secret ? "••••••••" : undefined}
              autoComplete="off"
            />
          </div>
          <PendingButton
            type="submit"
            size="sm"
            className="justify-self-end"
            pending={save.isPending}
            disabled={!clientId.trim() || (!secret.trim() && !app.has_secret)}
          >
            Save
          </PendingButton>
        </form>
        {p === "microsoft" ? <MicrosoftCompany app={app} /> : p === "google" ? <GoogleCompany app={app} /> : null}
        {p !== "zoom" && app.sync?.members ? (
          <p className="text-xs text-muted-foreground">
            {app.sync.members === 1 ? "1 person's calendar is" : `${app.sync.members} people's calendars are`} showing
            {app.sync.company ? ` (${app.sync.company} through company-wide access)` : ""}.
            {app.sync.problems ? ` ${app.sync.problems} couldn't be read; Workloop keeps trying.` : ""}
          </p>
        ) : null}
      </AppPanel>
    </>
  );
}

function Steps({ steps }: { steps: ReactNode[] }) {
  return (
    <ol className="space-y-2 text-ui">
      {steps.map((s, i) => (
        <li key={i} className="flex gap-2.5">
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-2xs font-medium">{i + 1}</span>
          <div className="min-w-0 flex-1">{s}</div>
        </li>
      ))}
    </ol>
  );
}

function Company({ children, on }: { children: ReactNode; on: boolean }) {
  return (
    <section className="grid gap-3 border-t pt-4">
      <div>
        <h3 className="text-sm font-semibold">Company-wide access {on ? <span className="ml-1 text-xs font-normal text-success">On</span> : null}</h3>
        <p className="text-xs text-muted-foreground">
          Show every member&apos;s meetings on the Calendar without each of them connecting. Workloop reads only members&apos; main calendars, keeps only
          meetings and out of office, and shows titles only to the people in a meeting.
        </p>
      </div>
      {children}
    </section>
  );
}

function MicrosoftCompany({ app }: { app: AppView }) {
  const save = useSave("microsoft", app.version);
  const canStart = app.enabled && !!app.tenant_id;
  return (
    <Company on={app.org_enabled}>
      <Steps
        steps={[
          <>
            In the same app registration, under <b>API permissions → Add → Microsoft Graph → Application permissions</b>, add <b>Calendars.Read</b>.
          </>,
          <>
            Press <b>Allow for the whole company</b> below and sign in as a Microsoft 365 admin to approve it.
          </>,
          <>
            To limit it to some mailboxes, set up an <b>application access policy</b> in Exchange Online.
          </>,
        ]}
      />
      <div className="flex flex-wrap justify-end gap-2">
        {app.org_enabled ? (
          <PendingButton size="sm" variant="outline" pending={save.isPending} onClick={() => save.mutate({ org_enabled: false })}>
            Turn off
          </PendingButton>
        ) : null}
        <Button size="sm" variant={app.org_enabled ? "ghost" : "default"} disabled={!canStart} asChild={canStart}>
          {canStart ? (
            <a href={consentUrl("microsoft")}>{app.org_enabled ? "Approve again" : "Allow for the whole company"}</a>
          ) : (
            <span>Allow for the whole company</span>
          )}
        </Button>
      </div>
      {!canStart ? <p className="text-xs text-muted-foreground">Turn Microsoft Teams on and save the Directory (tenant) ID first.</p> : null}
    </Company>
  );
}

function GoogleCompany({ app }: { app: AppView }) {
  const [key, setKey] = useState("");
  const [domains, setDomains] = useState((app.org_domains ?? []).join(", "));
  const save = useSave("google", app.version, () => setKey(""));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({ org_domains: domains, ...(key.trim() ? { service_account: key.trim() } : {}) });
  };
  const ready = !!app.service_account_email && (app.org_domains ?? []).length > 0;
  return (
    <Company on={app.org_enabled}>
      <Steps
        steps={[
          <>
            In the same Google Cloud project, open <b>IAM &amp; Admin → Service accounts</b>, create one, and under <b>Keys → Add key → JSON</b> download its
            key.
          </>,
          <>
            Copy the service account&apos;s <b>Client ID</b> (a number). In <b>admin.google.com → Security → API controls → Domain-wide delegation</b>, add it
            with the scope {code("https://www.googleapis.com/auth/calendar.events.readonly")}.
          </>,
          <>Paste the key and your company&apos;s email domains here, save, and turn company-wide access on.</>,
        ]}
      />
      <form onSubmit={submit} className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="google-key">
            Service account key{" "}
            {app.service_account_email ? (
              <span className="font-normal text-muted-foreground">(saved: {app.service_account_email}; paste a new one to replace it)</span>
            ) : null}
          </Label>
          <Textarea
            id="google-key"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            className="min-h-20 font-mono text-xs"
            placeholder='{ "type": "service_account", … }'
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="google-domains">Email domains</Label>
          <Input
            id="google-domains"
            value={domains}
            onChange={(e) => setDomains(e.target.value)}
            placeholder="company.com"
            autoComplete="off"
            spellCheck={false}
          />
          <p className="text-xs text-muted-foreground">
            Members with these email addresses show through company-wide access. Others can still connect their own account.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <label className="mr-auto flex items-center gap-2 text-ui">
            <Switch
              checked={app.org_enabled}
              disabled={save.isPending || (!ready && !app.org_enabled)}
              onCheckedChange={(org_enabled) => save.mutate({ org_enabled })}
              aria-label="Company-wide access on or off"
            />
            Company-wide access
          </label>
          <PendingButton type="submit" size="sm" pending={save.isPending} disabled={!key.trim() && domains.trim() === (app.org_domains ?? []).join(", ")}>
            Save
          </PendingButton>
        </div>
      </form>
    </Company>
  );
}

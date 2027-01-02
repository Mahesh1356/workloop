"use client";

import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, TriangleAlert } from "lucide-react";
import { type Brand } from "@/components/integrations/brand-logo";
import { AppCard, AppPanel, type CardStatus } from "@/components/integrations/app-cards";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { AppCardGridSkeleton } from "@/components/app/skeletons";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PendingButton } from "@/components/common/pending-button";
import { CopyField, copyText } from "@/components/integrations/copy-field";
import { SettingsPage } from "@/components/settings/settings-nav";
import { get, patch } from "@/lib/client/api";
import { errorText } from "@/lib/client/action-toast";
import { relativeTime } from "@/lib/shared/dates";

type Provider = "slack" | "teams" | "intercom";
type AppView = {
  provider: Provider;
  enabled: boolean;
  config: { [key: string]: string | null | undefined; app_id?: string; tenant_id?: string; region?: string; team_name?: string; app_name?: string; default_project?: string | null };
  has: Record<string, boolean>;
  version: number;
  last_event_at: string | null;
  request_url: string;
  public_https: boolean;
  manifest?: unknown;
};

const KEY = ["chat-apps"];

function useSave(provider: Provider) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: Record<string, unknown>) => patch<{ app: AppView }>(`/admin/chat-apps/${provider}`, b),
    onSuccess: (r, b) => {
      toast.success(b.enabled === true ? "Turned on" : b.enabled === false ? "Turned off" : "Saved and checked");
      qc.setQueryData<{ apps: AppView[] }>(KEY, (old) => (old ? { apps: old.apps.map((a) => (a.provider === provider ? r.app : a)) } : old));
    },
    onError: (e: Error) => toast.error(errorText(e, "Couldn't save")),
  });
}

/** Settings › Chat apps: bring-your-own Slack app, Microsoft Teams bot and Intercom. */
export function ChatAppsAdmin() {
  const q = useQuery({ queryKey: KEY, queryFn: ({ signal }) => get<{ apps: AppView[] }>("/admin/chat-apps", signal) });
  const app = (p: Provider) => q.data?.apps.find((a) => a.provider === p);
  return (
    <SettingsPage
      title="Chat apps"
      description="Create tickets from Slack, Microsoft Teams and Intercom, and preview ticket links there. Each uses your own app, so nothing is shared with a third party. For simple updates in a channel, use Chat and webhook notifications in a project's Integrations instead."
    >
      {q.isPending ? (
        <AppCardGridSkeleton count={3} />
      ) : q.error ? (
        <p className="text-sm text-destructive">{q.error.message}</p>
      ) : (
        <>
          {!q.data.apps[0]?.public_https ? (
            <div className="flex gap-2 tint [--tint:var(--tone-yellow)] rounded-xl border p-3 text-ui">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              <p>Slack, Teams and Intercom can only reach Workloop on a public https address. Set <code className="font-mono text-xs">APP_URL</code> to your site&apos;s address, then come back here.</p>
            </div>
          ) : null}
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <SlackCard app={app("slack")!} />
            <TeamsCard app={app("teams")!} />
            <IntercomCard app={app("intercom")!} />
          </ul>
        </>
      )}
    </SettingsPage>
  );
}

/**
 * One chat app: a card with its status and the facts that matter, and a side
 * panel (like a ticket's details) with the steps, addresses, secrets and options.
 */
function Card({ brand, title, blurb, app, children }: { brand: Brand; title: string; blurb: string; app: AppView; children: ReactNode }) {
  const save = useSave(app.provider);
  const [open, setOpen] = useState(false);
  const ready = app.provider === "slack" ? app.has.signing_secret && app.has.bot_token : app.provider === "teams" ? !!app.config.app_id && app.has.app_password : app.has.access_token && app.has.client_secret;
  const status: CardStatus = app.enabled ? { label: "On", tone: "on" } : ready ? { label: "Off, ready to turn on", tone: "off" } : { label: "Not set up", tone: "off" };
  const where = app.config.team_name ? `${app.config.team_name} workspace` : app.config.app_name ? String(app.config.app_name) : null;
  const facts = [
    where,
    app.config.default_project ? `New tickets go to ${app.config.default_project}` : null,
    app.last_event_at ? `last heard ${relativeTime(app.last_event_at)}` : app.enabled ? "nothing heard yet" : null,
  ].filter(Boolean);
  const toggle = (
    <Switch
      aria-label={`${title} on or off`}
      checked={app.enabled}
      pending={save.isPending}
      disabled={save.isPending || (!ready && !app.enabled)}
      onCheckedChange={(v) => save.mutate({ version: app.version, enabled: v })}
    />
  );
  return (
    <>
      <AppCard
        brand={brand}
        name={title}
        status={status}
        text={blurb}
        testId={`chat-app-${app.provider}`}
        onOpen={() => setOpen(true)}
        summary={facts.length ? <span className="text-foreground">{facts.join(" · ")}</span> : null}
        action={
          <span className="flex items-center gap-2">
            <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setOpen(true)}>{ready || app.enabled ? "Manage" : "Set up"}</Button>
            {toggle}
          </span>
        }
      />
      <AppPanel
        open={open}
        onClose={() => setOpen(false)}
        brand={brand}
        name={title}
        status={status}
        text={blurb}
        aside={toggle}
        testId={`chat-app-panel-${app.provider}`}
        note={facts.length ? <p className="mt-2 text-xs text-muted-foreground">{facts.join(" · ")}</p> : null}
      >
        {children}
      </AppPanel>
    </>
  );
}

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="space-y-2 text-ui">
      {items.map((s, i) => (
        <li key={i} className="flex gap-2.5">
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-2xs font-medium">{i + 1}</span>
          <div className="min-w-0 flex-1">{s}</div>
        </li>
      ))}
    </ol>
  );
}

function SecretInput({ id, label, saved, value, onChange, placeholder }: { id: string; label: string; saved: boolean; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label} {saved ? <span className="font-normal text-muted-foreground">(saved; paste a new one to replace it)</span> : null}
      </Label>
      <Input id={id} type="password" autoComplete="off" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} placeholder={saved ? "••••••••" : placeholder} />
    </div>
  );
}

function ProjectInput({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Default project key <span className="font-normal text-muted-foreground">(optional)</span></Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} placeholder="WL" maxLength={6} className="max-w-32 font-mono" />
    </div>
  );
}

/** Only fields that changed are sent; empty secret fields keep what's saved. */
function changes(app: AppView, f: Record<string, string>, secretKeys: string[]) {
  const b: Record<string, unknown> = { version: app.version };
  for (const [k, v] of Object.entries(f)) {
    if (secretKeys.includes(k)) {
      if (v.trim()) b[k] = v.trim();
    } else if (k === "default_project") {
      if ((app.config.default_project ?? "") !== v.trim()) b.default_project = v.trim() || null;
    } else if ((app.config[k] ?? "") !== v.trim()) b[k] = v.trim();
  }
  return b;
}

function UpgradeNote({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed px-3 py-2 text-xs leading-relaxed text-muted-foreground">{children}</p>;
}

function SlackCard({ app }: { app: AppView }) {
  const save = useSave("slack");
  const [f, setF] = useState({ signing_secret: "", bot_token: "", default_project: app.config.default_project ?? "" });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  return (
    <Card brand="slack" title="Slack app" blurb="/workloop command, a Create Workloop ticket shortcut on messages, previews of ticket links, and Workloop forms people can fill in Slack." app={app}>
      <UpgradeNote>
        Set this up before Workloop 0.3.1? Forms in Slack need three more permissions. In your Slack app, open <b>App Manifest</b>, paste the new manifest (Copy manifest below) and save, then choose <b>Reinstall to Workspace</b>. Your signing secret and bot token stay the same.
      </UpgradeNote>
      <Steps
        items={[
          <>Go to <b>api.slack.com/apps</b> → <b>Create New App</b> → <b>From an app manifest</b>, pick your workspace, and paste this manifest (JSON). It sets up the command, shortcuts, link previews and scopes for you.
            <div className="mt-1.5 flex gap-2">
              <Button size="sm" variant="outline" onClick={() => copyText(JSON.stringify(app.manifest, null, 2), "Manifest copied")}>Copy manifest</Button>
              <Button size="sm" variant="outline" asChild>
                <a href="/brand/workloop-slack-icon.png" download="workloop-slack-icon.png"><Download /> Download icon</a>
              </Button>
            </div>
          </>,
          <>Add the icon: in your app&apos;s <b>Basic Information</b>, under <b>Display Information</b>, choose <b>Add App Icon</b> and upload the icon you downloaded. The background colour is already set by the manifest. Slack doesn&apos;t let the manifest set the icon, so this one step is by hand.</>,
          <>Choose <b>Install to Workspace</b> and allow it.</>,
          <>From <b>Basic Information</b>, copy the <b>Signing Secret</b>. From <b>OAuth &amp; Permissions</b>, copy the <b>Bot User OAuth Token</b> (starts with xoxb-). Paste both below and save.</>,
          <>Turn the switch on. People are matched to Workloop by their Slack email, and tickets are created as them, with their permissions.</>,
        ]}
      />
      <div>
        <p className="mb-1 text-xs text-muted-foreground">Request URL (already in the manifest)</p>
        <CopyField value={app.request_url} label="Request URL" />
      </div>
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(changes(app, f, ["signing_secret", "bot_token"]), { onSuccess: () => setF((x) => ({ ...x, signing_secret: "", bot_token: "" })) });
        }}
      >
        <SecretInput id="sl-sign" label="Signing secret" saved={!!app.has.signing_secret} value={f.signing_secret} onChange={set("signing_secret")} />
        <SecretInput id="sl-token" label="Bot token" saved={!!app.has.bot_token} value={f.bot_token} onChange={set("bot_token")} placeholder="xoxb-…" />
        <ProjectInput id="sl-proj" value={f.default_project} onChange={set("default_project")} />
        <div className="flex items-end justify-between gap-2 sm:col-span-2">
          <p className="text-xs text-muted-foreground">{app.config.team_name ? `Connected to the ${app.config.team_name} Slack workspace.` : "Workloop checks the token with Slack when you save."}</p>
          <PendingButton type="submit" size="sm" pending={save.isPending}>Save</PendingButton>
        </div>
      </form>
    </Card>
  );
}

function TeamsCard({ app }: { app: AppView }) {
  const save = useSave("teams");
  const [f, setF] = useState({ app_id: app.config.app_id ?? "", tenant_id: app.config.tenant_id ?? "", app_password: "", default_project: app.config.default_project ?? "" });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  return (
    <Card
      brand="teams"
      title="Microsoft Teams bot"
      blurb="Optional, for teams that can register an Azure bot: create tickets from messages or by mentioning the bot, preview ticket links, and fill Workloop forms in Teams. Plain notifications don't need this."
      app={app}
    >
      <UpgradeNote>
        Set this up before Workloop 0.3.1? To fill forms in Teams, download the Teams app again and upload it as an update (<b>Apps → Manage your apps → Workloop → Update</b>). Workloop lists a team&apos;s channels for &quot;Send to Teams&quot; once the bot is in that team, and learns a channel when someone mentions the bot there.
      </UpgradeNote>
      <Steps
        items={[
          <>In the <b>Azure portal</b>, choose <b>Create a resource</b>, search for <b>Azure Bot</b> and create it. For <b>Type of App</b> pick <b>Single Tenant</b> (new multi-tenant bots are no longer offered) and let it create a new Microsoft App ID.</>,
          <>Open the bot&apos;s <b>Configuration</b>. Paste the URL below into <b>Messaging endpoint</b> and apply. Copy the <b>Microsoft App ID</b> and <b>App Tenant ID</b>.</>,
          <>Next to Microsoft App ID choose <b>Manage</b> → <b>Certificates &amp; secrets</b> → <b>New client secret</b>, and copy its <b>Value</b>.</>,
          <>Under <b>Channels</b>, add <b>Microsoft Teams</b> and agree to its terms.</>,
          <>Paste the ids and secret below and save. Then <b>Download the Teams app</b>, and in Teams choose <b>Apps → Manage your apps → Upload an app</b> (or ask your Teams admin to upload it for everyone).</>,
        ]}
      />
      <div>
        <p className="mb-1 text-xs text-muted-foreground">Messaging endpoint</p>
        <CopyField value={app.request_url} label="Messaging endpoint" />
      </div>
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(changes(app, f, ["app_password"]), { onSuccess: () => setF((x) => ({ ...x, app_password: "" })) });
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="tm-app">Microsoft App ID</Label>
          <Input id="tm-app" value={f.app_id} onChange={(e) => set("app_id")(e.target.value)} placeholder="00000000-0000-0000-0000-000000000000" className="font-mono" spellCheck={false} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="tm-tenant">App Tenant ID</Label>
          <Input id="tm-tenant" value={f.tenant_id} onChange={(e) => set("tenant_id")(e.target.value)} placeholder="00000000-0000-0000-0000-000000000000" className="font-mono" spellCheck={false} />
        </div>
        <SecretInput id="tm-secret" label="Client secret" saved={!!app.has.app_password} value={f.app_password} onChange={set("app_password")} />
        <ProjectInput id="tm-proj" value={f.default_project} onChange={set("default_project")} />
        <div className="flex flex-wrap items-end justify-between gap-2 sm:col-span-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!app.config.app_id}
            onClick={() => window.open("/api/v1/admin/chat-apps/teams/package", "_blank", "noopener")}
          >
            <Download /> Download the Teams app
          </Button>
          <PendingButton type="submit" size="sm" pending={save.isPending}>Save</PendingButton>
        </div>
      </form>
    </Card>
  );
}

function IntercomCard({ app }: { app: AppView }) {
  const save = useSave("intercom");
  const [f, setF] = useState({ access_token: "", client_secret: "", region: app.config.region ?? "us", default_project: app.config.default_project ?? "" });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  return (
    <Card
      brand="intercom"
      title="Intercom"
      blurb="Teammates turn a conversation into a ticket, or link it to one, with a note. Workloop then notes each status change in the conversation."
      app={app}
    >
      <Steps
        items={[
          <>In Intercom, open <b>Settings → Integrations → Developer Hub</b> and create a new app for your workspace.</>,
          <>From <b>Authentication</b>, copy the <b>Access token</b>. From <b>Basic information</b>, copy the <b>Client secret</b>.</>,
          <>Open <b>Webhooks</b>, paste the URL below as the endpoint, tick the topic <b>conversation.admin.noted</b>, and save.</>,
          <>Paste the token and secret below, save, and turn it on.</>,
          <>In a conversation, write a note: <code className="font-mono text-xs">workloop new WL Checkout fails on Safari</code> creates a ticket; <code className="font-mono text-xs">workloop link WL-12</code> links an existing one. Teammates are matched by email.</>,
        ]}
      />
      <div>
        <p className="mb-1 text-xs text-muted-foreground">Webhook endpoint URL</p>
        <CopyField value={app.request_url} label="Webhook URL" />
      </div>
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(changes(app, f, ["access_token", "client_secret"]), { onSuccess: () => setF((x) => ({ ...x, access_token: "", client_secret: "" })) });
        }}
      >
        <SecretInput id="ic-token" label="Access token" saved={!!app.has.access_token} value={f.access_token} onChange={set("access_token")} />
        <SecretInput id="ic-secret" label="Client secret" saved={!!app.has.client_secret} value={f.client_secret} onChange={set("client_secret")} />
        <div className="space-y-1.5">
          <Label htmlFor="ic-region">Data region</Label>
          <Select value={f.region} onValueChange={set("region")}>
            <SelectTrigger id="ic-region" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="us">United States</SelectItem>
              <SelectItem value="eu">Europe</SelectItem>
              <SelectItem value="au">Australia</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <ProjectInput id="ic-proj" value={f.default_project} onChange={set("default_project")} />
        <div className="flex items-end justify-between gap-2 sm:col-span-2">
          <p className="text-xs text-muted-foreground">{app.config.app_name ? `Connected to ${app.config.app_name}.` : "Workloop checks the token with Intercom when you save."}</p>
          <PendingButton type="submit" size="sm" pending={save.isPending}>Save</PendingButton>
        </div>
      </form>
    </Card>
  );
}

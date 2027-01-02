"use client";

import { useMemo, useState } from "react";
import Link from "@/components/app/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Bot, Check, GitBranch, MessagesSquare, Plug, Search, Webhook, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { get } from "@/lib/client/api";
import { useMe } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";
import { AiProviderBody, AiSurfaceTags, providerBrand, providerShortcut, providerStatus, useAiCounts, useOneClick } from "@/components/settings/ai-connection";
import { AI_PROVIDERS, type AiProvider } from "@/lib/shared/ai-apps";
import { type Brand } from "./brand-logo";
import { AppCard, AppPanel, PanelSection } from "./app-cards";
import { useConnections } from "./hooks";
import { useChannels, type ChannelKind } from "./channel-hooks";
import { GithubConnections } from "./github-connections";
import { NotificationChannels } from "./notification-channels";
import { Progress } from "@/components/ui/progress";

type Group = "ai" | "code" | "chat" | "dev";
type Way = { key: string; label: string };
type App = { id: string; brand: Brand; name: string; group: Group; text: string; ways: Way[]; ai?: AiProvider; channel?: ChannelKind; chatApp?: "slack" | "teams" | "intercom"; email?: true };

/** Every app Workloop connects to today. Only what really works is listed here. */
export const INTEGRATIONS: App[] = [
  // AI apps: one card per maker, with each way to connect inside (src/lib/shared/ai-apps.ts).
  ...AI_PROVIDERS.map((p): App => ({ id: p.id, brand: providerBrand(p), name: p.name, group: "ai", ai: p, text: p.text, ways: [] })),
  { id: "github", brand: "github", name: "GitHub", group: "code", text: "Link commits, branches and pull requests to tickets; merged PRs can close them.", ways: [{ key: "repo", label: "Repository webhook" }] },
  { id: "bitbucket", brand: "bitbucket", name: "Bitbucket Cloud", group: "code", text: "Link commits, branches and pull requests to tickets from Bitbucket Cloud.", ways: [{ key: "repo", label: "Repository webhook" }] },
  { id: "slack", brand: "slack", name: "Slack", group: "chat", channel: "slack", chatApp: "slack", text: "Post ticket and sprint updates to a channel, and create tickets from Slack.", ways: [{ key: "channel", label: "Channel updates" }, { key: "app", label: "Slack app" }] },
  { id: "teams", brand: "teams", name: "Microsoft Teams", group: "chat", channel: "teams", chatApp: "teams", text: "Post updates to a Teams channel, and create tickets from Teams.", ways: [{ key: "channel", label: "Channel updates" }, { key: "app", label: "Teams app" }] },
  { id: "discord", brand: "discord", name: "Discord", group: "chat", channel: "discord", text: "Post ticket and sprint updates to a Discord channel.", ways: [{ key: "channel", label: "Channel updates" }] },
  { id: "google_chat", brand: "google_chat", name: "Google Chat", group: "chat", channel: "google_chat", text: "Post updates to a Google Chat space, one thread per ticket.", ways: [{ key: "channel", label: "Channel updates" }] },
  { id: "intercom", brand: "intercom", name: "Intercom", group: "chat", chatApp: "intercom", text: "Turn support conversations into tickets and show their status in Intercom.", ways: [{ key: "app", label: "Intercom app" }] },
  { id: "email", brand: "email", name: "Email", group: "chat", email: true, text: "Send notification emails through your own email account (SMTP). One connection for the whole workspace.", ways: [{ key: "workspace", label: "Workspace" }] },
  { id: "webhook", brand: "webhook", name: "Webhooks", group: "dev", channel: "webhook", text: "Send signed JSON events to your own server.", ways: [{ key: "channel", label: "Signed JSON" }] },
];

/** Each kind's heading on the All tab: a soft colour, an icon and one line on what it's for. */
const GROUP_LOOK: Record<Group, { tint: string; icon: LucideIcon; text: string }> = {
  ai: { tint: "var(--tone-violet)", icon: Bot, text: "Let AI apps read and change tickets and docs as you." },
  code: { tint: "var(--tone-pink)", icon: GitBranch, text: "Link commits, branches and pull requests to tickets." },
  chat: { tint: "var(--tone-blue)", icon: MessagesSquare, text: "Send updates to your team and create tickets from chat." },
  dev: { tint: "var(--tone-orange)", icon: Webhook, text: "Send events to your own server." },
};

const GROUPS: { id: Group | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "ai", label: "AI apps" },
  { id: "code", label: "Code" },
  { id: "chat", label: "Chat, email and support" },
  { id: "dev", label: "Developers" },
];

const GROUP_ORDER: Group[] = ["ai", "code", "chat", "dev"];

type State = {
  label: string;
  tone: "on" | "off" | "muted";
  done: Set<string>;
  /** "3 channels", "2 repositories": shown on the card where an app can have several. */
  count?: string;
  /** Something that failed, like a webhook that stopped delivering. */
  warn?: string;
};
type StatusFilter = "all" | "connected" | "not";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;


/**
 * The top of a project's Integrations tab: every app Workloop works with, how
 * many, whether each is connected, and the way to set it up.
 */
export function IntegrationsOverview({ projectKey, canManage }: { projectKey: string; canManage: boolean }) {
  const me = useMe();
  const isSettingsAdmin = (me.data?.permissions ?? []).includes("settings.manage");
  const repos = useConnections(projectKey, canManage);
  const channels = useChannels({ project: projectKey });
  const chatApps = useQuery({
    queryKey: ["chat-apps"],
    queryFn: ({ signal }) => get<{ apps: { provider: "slack" | "teams" | "intercom"; enabled: boolean }[] }>("/admin/chat-apps", signal),
    enabled: isSettingsAdmin,
  });
  // Any member can see whether the workspace has email; only admins see its settings.
  const email = useQuery({
    queryKey: ["email-status"],
    queryFn: ({ signal }) => get<{ connected: boolean; enabled: boolean; status: "ok" | "failing" | null }>("/email", signal),
  });
  const tokens = useQuery({
    queryKey: ["profile", "tokens"],
    queryFn: ({ signal }) => get<{ tokens: { revoked_at: string | null; expires_at: string | null }[]; access: { enabled: boolean; allowed: boolean } }>("/profile/tokens", signal),
  });
  const ai = useAiCounts();
  const [group, setGroup] = useState<Group | "all">("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  // The side panel: which app, and whether to open its "add" window straight away (a card's shortcut).
  // `n` counts openings, so each one starts the panel fresh (on the form for a shortcut).
  const [open, setOpen] = useState<{ id: string; add: boolean; n: number } | null>(null);
  const oneClick = useOneClick();

  const state = useMemo(() => {
    const out = new Map<string, State>();
    const access = tokens.data?.access;
    for (const a of INTEGRATIONS) {
      const done = new Set<string>();
      if (a.ai) {
        const { n } = providerStatus(a.ai, ai.count);
        if (n) out.set(a.id, { label: "Connected", tone: "on", done });
        else if (access && !access.enabled) out.set(a.id, { label: "Off in this workspace", tone: "muted", done });
        else if (access && !access.allowed) out.set(a.id, { label: "Off for you", tone: "muted", done });
        else out.set(a.id, { label: "Not connected", tone: "off", done });
        continue;
      }
      const counts: string[] = [];
      let warn: string | undefined;
      if (a.group === "code") {
        const conns = (repos.data?.connections ?? []).filter((c) => (c.provider ?? "github") === a.id);
        if (conns.length) {
          done.add("repo");
          counts.push(plural(conns.length, "repository", "repositories"));
          if (conns.some((c) => c.deliveries[0]?.status === "error")) warn = "A delivery failed";
        }
      }
      if (a.channel) {
        const list = (channels.data?.channels ?? []).filter((c) => c.kind === a.channel);
        if (list.some((c) => c.enabled)) done.add("channel");
        if (list.length) counts.push(a.channel === "webhook" ? plural(list.length, "webhook", "webhooks") : plural(list.length, "channel", "channels"));
        if (list.some((c) => c.enabled && c.last_status === "failing")) warn = "A channel is failing";
      }
      if (a.chatApp && (chatApps.data?.apps ?? []).some((x) => x.provider === a.chatApp && x.enabled)) done.add("app");
      if (a.email && email.data?.connected && email.data.enabled) {
        done.add("workspace");
        counts.push("Connected (workspace)");
        if (email.data.status === "failing") warn = "Sending is failing";
      }
      const label = done.size ? (done.size === a.ways.length || a.ways.length === 1 ? "Connected" : "Partly set up") : "Not connected";
      out.set(a.id, { label, tone: done.size ? "on" : "off", done, count: counts.join(" · ") || undefined, warn });
    }
    return out;
  }, [ai.count, tokens.data, repos.data, channels.data, chatApps.data, email.data]);

  // Until every list that says what's connected has loaded, shimmer the counts and statuses
  // instead of showing everything as "Not connected" for a moment.
  const loading = ai.loading || [repos, channels, chatApps, tokens, email].some((q) => q.isLoading);
  const isOn = (a: App) => state.get(a.id)?.tone === "on";
  const inGroup = INTEGRATIONS.filter((a) => group === "all" || a.group === group);
  const q = query.trim().toLowerCase();
  // Search looks at the name, the description and, for AI apps, each way to connect (so "codex" finds ChatGPT).
  const matches = (a: App) => !q || [a.name, a.text, ...(a.ai?.surfaces.map((x) => x.name) ?? [])].some((t) => t.toLowerCase().includes(q));
  const shown = inGroup.filter((a) => matches(a) && (status === "all" || (status === "connected" ? isOn(a) : !isOn(a))));
  const connected = INTEGRATIONS.filter(isOn).length;
  const openApp = open ? INTEGRATIONS.find((a) => a.id === open.id) ?? null : null;
  /** Open the app's side panel; a shortcut (`add`) opens it on the add form. */
  const show = (a: App, add = false) => setOpen((o) => ({ id: a.id, add, n: (o?.n ?? 0) + 1 }));

  /** A card's shortcut button. The whole card opens the side panel too. */
  const action = (a: App) => {
    if (a.ai) {
      return providerShortcut(a.ai, isOn(a), () => show(a), oneClick);
    }
    if (a.group === "code") {
      if (!canManage) return <span className="text-xs text-muted-foreground">A project admin sets it up</span>;
      return <Button size="sm" variant="outline" onClick={() => show(a, true)} data-testid={`setup-${a.id}`}>{isOn(a) ? "Add repository" : "Set up"}</Button>;
    }
    if (a.channel) {
      if (channels.data && !channels.data.can_manage) return <span className="text-xs text-muted-foreground">A project admin sets it up</span>;
      return <Button size="sm" variant="outline" onClick={() => show(a, true)} data-testid={`setup-${a.id}`}>{a.id === "webhook" ? "Add webhook" : "Add channel"}</Button>;
    }
    if (a.email) {
      if (isSettingsAdmin) return <Button size="sm" variant="outline" asChild><Link href="/settings/email">{isOn(a) ? "Manage" : "Set up"}</Link></Button>;
      return <span className="text-xs text-muted-foreground">{isOn(a) ? "Set up by an admin" : "An admin sets it up"}</span>;
    }
    if (isSettingsAdmin) return <Button size="sm" variant="outline" asChild><Link href="/settings/chat-apps">Set up</Link></Button>;
    return <span className="text-xs text-muted-foreground">An admin sets it up</span>;
  };

  const count = (n: number | null, on: boolean) =>
    n === null ? (
      <span className="skeleton inline-block h-3 w-3 rounded-sm" aria-hidden="true" />
    ) : (
      <span className={cn("rounded-md px-1.5 text-2xs leading-5 font-medium tabular-nums", on ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}>{n}</span>
    );

  /** One kind of app: an underlined tab with its count. */
  const kindTab = (on: boolean, label: string, n: number, onClick: () => void, key: string) => (
    <button
      key={key}
      role="tab"
      aria-selected={on}
      onClick={onClick}
      className={cn(
        "relative inline-flex h-10 shrink-0 items-center gap-1.5 px-2.5 text-ui transition-colors outline-none focus-visible:text-foreground",
        "after:absolute after:inset-x-1.5 after:bottom-0 after:h-0.5 after:rounded-full",
        on ? "font-medium text-foreground after:bg-primary" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
      {count(n, on)}
    </button>
  );

  /** One status: a small chip with a coloured dot. */
  const statusChip = (on: boolean, label: string, dot: string | null, n: number | null, onClick: () => void, key: string) => (
    <button
      key={key}
      role="tab"
      aria-selected={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        on ? "border-foreground/20 bg-foreground text-background" : "bg-background text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      {dot ? <span aria-hidden className="size-1.5 rounded-full" style={{ background: dot }} /> : null}
      {label}
      {n === null ? <span className="skeleton inline-block h-3 w-3 rounded-sm" aria-hidden="true" /> : <span className={cn("tabular-nums", on ? "opacity-70" : "opacity-60")}>{n}</span>}
    </button>
  );
  const pct = INTEGRATIONS.length ? Math.round((connected / INTEGRATIONS.length) * 100) : 0;

  return (
    <section aria-labelledby="int-title" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="wl-tile flex size-10 shrink-0 items-center justify-center rounded-xl [--tint:var(--tone-blue)]"><Plug className="size-5" aria-hidden /></span>
          <div className="min-w-0">
            <h1 id="int-title" className="text-base font-semibold tracking-tight md:text-lg">Integrations</h1>
            <p className="mt-0.5 text-ui text-muted-foreground">Connect AI apps, code, chat and support tools to Workloop. Open a card to set it up or see its details.</p>
          </div>
        </div>
        <div className="w-full shrink-0 rounded-xl border bg-card px-3.5 py-2.5 sm:w-56" data-testid="integrations-count">
          <p className="flex items-baseline gap-1.5 text-ui">
            {loading ? (
              <span className="skeleton inline-block h-4 w-4 rounded-sm" aria-label="Loading" />
            ) : (
              <span className={cn("text-lg leading-none font-semibold tabular-nums", connected ? "text-success" : "text-foreground")}>{connected}</span>
            )}
            <span className="text-muted-foreground">of <span className="font-medium text-foreground tabular-nums">{INTEGRATIONS.length}</span> apps connected</span>
          </p>
          <Progress className="mt-2" aria-hidden value={loading ? 0 : pct} color="var(--tone-green)" />
        </div>
      </div>

      <div role="tablist" aria-label="Filter by kind" className="-mx-1 flex overflow-x-auto border-b px-1 [scrollbar-width:none]">
        {GROUPS.map((g) => kindTab(group === g.id, g.label, g.id === "all" ? INTEGRATIONS.length : INTEGRATIONS.filter((a) => a.group === g.id).length, () => setGroup(g.id), g.id))}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div role="tablist" aria-label="Filter by status" className="flex flex-wrap items-center gap-1.5">
          {statusChip(status === "all", "Any", null, inGroup.length, () => setStatus("all"), "any")}
          {statusChip(status === "connected", "Connected", "var(--tone-green)", loading ? null : inGroup.filter(isOn).length, () => setStatus("connected"), "connected")}
          {statusChip(status === "not", "Not connected", "var(--muted-foreground)", loading ? null : inGroup.filter((a) => !isOn(a)).length, () => setStatus("not"), "not")}
        </div>
        <div className="relative w-full sm:w-60">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search apps" aria-label="Search apps" className="h-8 rounded-full pl-8 text-xs" />
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-ui text-muted-foreground">
          {q ? `No app matches “${query.trim()}”.` : status === "connected" ? "Nothing connected here yet. Open a card to set one up." : "Everything here is connected."}
        </p>
      ) : (
        <div className="space-y-6 rounded-2xl bg-muted/30 p-4 sm:p-5">
          {GROUP_ORDER.filter((g) => shown.some((a) => a.group === g)).map((g) => {
            const look = GROUP_LOOK[g];
            const list = shown.filter((a) => a.group === g);
            const Icon = look.icon;
            return (
              <section key={g} aria-label={GROUPS.find((x) => x.id === g)!.label} style={{ ["--tint" as string]: look.tint }}>
                <div className="mb-3 flex items-center gap-2.5">
                  <span className="wl-tile flex size-7 shrink-0 items-center justify-center rounded-lg"><Icon className="size-3.5" aria-hidden /></span>
                  <h2 className="text-sm font-semibold">{GROUPS.find((x) => x.id === g)!.label}</h2>
                  <span className="text-xs text-muted-foreground tabular-nums">{list.length}</span>
                  <span className="hidden min-w-0 truncate text-xs text-muted-foreground sm:inline">· {look.text}</span>
                </div>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-3">
                  {list.map((a) => {
            const s = state.get(a.id)!;
            return (
              <AppCard
                key={a.id}
                brand={a.brand}
                name={a.name}
                status={s}
                text={a.text}
                testId={`integration-${a.id}`}
                loading={loading}
                onOpen={() => show(a)}
                summary={s.count || s.warn ? (
                  <>
                    {s.count ? <span className="text-foreground">{s.count}</span> : null}
                    {s.warn ? (
                      <span className="inline-flex items-center gap-1 text-warning"><AlertTriangle className="size-3" aria-hidden /> {s.warn}</span>
                    ) : null}
                  </>
                ) : null}
                badges={a.ai ? <AiSurfaceTags provider={a.ai} count={ai.count} loading={loading} /> : a.ways.map((w) => (
                  <Badge key={w.key} variant="outline" className="h-5 gap-1 px-1.5 text-2xs font-normal">
                    {s.done.has(w.key) ? <Check className="size-3" aria-label="set up" /> : null}
                    {w.label}
                  </Badge>
                ))}
                action={action(a)}
              />
            );
          })}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      <div className="flex items-center gap-2 pt-2 text-xs text-muted-foreground">
        <ArrowRight className="size-3.5" aria-hidden />
        AI apps work across the whole workspace. Repositories and channels are set up for this project.
      </div>

      <IntegrationPanel
        app={openApp}
        startAdding={!!open?.add}
        opening={open?.n ?? 0}
        onClose={() => setOpen(null)}
        state={openApp ? state.get(openApp.id)! : null}
        projectKey={projectKey}
        canManage={canManage}
        isSettingsAdmin={isSettingsAdmin}
      />
    </section>
  );
}

/**
 * The side panel for one app, like a ticket's details: its setup when it isn't
 * connected, and its connections (with edit, test, remove and add another) when it is.
 */
function IntegrationPanel({ app, state, startAdding, opening, onClose, projectKey, canManage, isSettingsAdmin }: {
  app: App | null;
  state: State | null;
  startAdding: boolean;
  opening: number;
  onClose: () => void;
  projectKey: string;
  canManage: boolean;
  isSettingsAdmin: boolean;
}) {
  if (!app || !state) return <AppPanel open={false} onClose={onClose} name="" status={{ label: "", tone: "off" }} text="">{null}</AppPanel>;
  return (
    <AppPanel
      open
      onClose={onClose}
      brand={app.brand}
      name={app.name}
      status={state}
      text={app.text}
      testId="integration-panel"
      note={state.warn ? (
        <p className="mt-2 inline-flex items-center gap-1 text-xs text-warning"><AlertTriangle className="size-3.5" aria-hidden /> {state.warn}. Check the list below.</p>
      ) : null}
    >
      {app.ai ? <AiPanel app={app} state={state} /> : null}
      {app.group === "code" ? (
        <PanelSection title="Repositories in this project">
          <GithubConnections
            key={opening}
            projectKey={projectKey}
            canManage={canManage}
            provider={app.id === "bitbucket" ? "bitbucket" : "github"}
            startAdding={startAdding}
          />
        </PanelSection>
      ) : null}
      {app.channel ? (
        <PanelSection title={app.channel === "webhook" ? "Webhooks in this project" : "Channel updates in this project"}>
          <NotificationChannels key={opening} scope={{ project: projectKey }} kind={app.channel} startAdding={startAdding} />
        </PanelSection>
      ) : null}
      {app.chatApp ? <ChatAppBlock app={app} state={state} isSettingsAdmin={isSettingsAdmin} /> : null}
      {app.email ? <EmailBlock state={state} isSettingsAdmin={isSettingsAdmin} /> : null}
    </AppPanel>
  );
}


function AiPanel({ app, state }: { app: App; state: State }) {
  const { count } = useAiCounts();
  const blocked = state.tone === "muted" ? (
    <p className="rounded-xl border border-dashed px-3 py-2 text-xs text-muted-foreground">
      {state.label === "Off for you"
        ? "The AI connection is turned off for you in this workspace. Ask a workspace admin."
        : "The AI connection is off in this workspace. An admin turns it on in Settings › AI connection."}
    </p>
  ) : undefined;
  return <AiProviderBody key={app.id} provider={app.ai!} count={count} blocked={blocked} />;
}

const CHAT_APP_TEXT: Record<"slack" | "teams" | "intercom", string> = {
  slack: "The /workloop command, a Create Workloop ticket shortcut on messages, previews of ticket links, and forms people can fill in Slack. A workspace admin sets it up once for every project.",
  teams: "Create tickets from messages or by mentioning the bot, preview ticket links, and fill forms in Teams. A workspace admin sets it up once for every project.",
  intercom: "Turn support conversations into tickets and show their status in Intercom. A workspace admin sets it up once.",
};

function ChatAppBlock({ app, state, isSettingsAdmin }: { app: App; state: State; isSettingsAdmin: boolean }) {
  const kind = app.chatApp!;
  const on = state.done.has("app");
  const name = kind === "intercom" ? "Intercom app" : kind === "slack" ? "Slack app" : "Teams app";
  return (
    <PanelSection title={name}>
      <div className="flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="text-ui">{CHAT_APP_TEXT[kind]}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {isSettingsAdmin ? (on ? "On for this workspace." : "Not set up yet.") : "Workspace admins manage it in Settings › Chat apps."}
          </p>
        </div>
        {isSettingsAdmin ? (
          <Button size="sm" variant="outline" asChild className="shrink-0">
            <Link href="/settings/chat-apps">{on ? "Manage" : "Set up"} <ArrowRight className="opacity-60" /></Link>
          </Button>
        ) : null}
      </div>
    </PanelSection>
  );
}

/** Email is one connection for the whole workspace: projects show it and link to Settings › Email. */
function EmailBlock({ state, isSettingsAdmin }: { state: State; isSettingsAdmin: boolean }) {
  const on = state.done.has("workspace");
  return (
    <PanelSection title="Workspace email">
      <div className="flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="text-ui">
            {on
              ? "Connected for the whole workspace. Every project sends its notification emails through it."
              : "Not set up yet. Once a workspace admin connects an email account, every project uses it."}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {isSettingsAdmin ? "You manage it in Settings › Email." : "Workspace admins manage it in Settings › Email."}
          </p>
        </div>
        {isSettingsAdmin ? (
          <Button size="sm" variant="outline" asChild className="shrink-0">
            <Link href="/settings/email">{on ? "Manage" : "Set up"} <ArrowRight className="opacity-60" /></Link>
          </Button>
        ) : null}
      </div>
    </PanelSection>
  );
}

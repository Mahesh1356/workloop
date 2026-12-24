"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { get } from "@/lib/client/api";
import { useMe } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";
import { ConnectedAppsList, ONE_CLICK_LABEL, SetupGuide, brandForApp, useConnectedApps, useOneClick, type AiAppId } from "@/components/settings/ai-connection";
import { BrandTile, type Brand } from "./brand-logo";
import { useConnections } from "./hooks";
import { useChannels, type ChannelKind } from "./channel-hooks";
import { GithubConnections } from "./github-connections";
import { NotificationChannels } from "./notification-channels";

type Group = "ai" | "code" | "chat" | "dev";
type Way = { key: string; label: string };
type App = { id: string; brand: Brand; name: string; group: Group; text: string; ways: Way[]; ai?: AiAppId; channel?: ChannelKind; chatApp?: "slack" | "teams" | "intercom" };

/** Every app Workloop connects to today. Only what really works is listed here. */
export const INTEGRATIONS: App[] = [
  { id: "claude", brand: "claude", name: "Claude", group: "ai", ai: "claude", text: "Ask Claude on the web, desktop or phone to find, create and update tickets and docs.", ways: [{ key: "oauth", label: "Sign in with Workloop" }] },
  { id: "chatgpt", brand: "chatgpt", name: "ChatGPT", group: "ai", ai: "chatgpt", text: "Look up and change tickets and docs from ChatGPT on the web.", ways: [{ key: "oauth", label: "Sign in with Workloop" }] },
  { id: "claude_code", brand: "claude_code", name: "Claude Code", group: "ai", ai: "claude-code", text: "Pick up tickets and update them from your terminal while you code.", ways: [{ key: "oauth", label: "Sign in with Workloop" }] },
  { id: "cursor", brand: "cursor", name: "Grok Build (Cursor)", group: "ai", ai: "cursor", text: "Read and update tickets from the agent in Grok Build, formerly Cursor.", ways: [{ key: "oauth", label: "Sign in with Workloop" }] },
  { id: "vscode", brand: "vscode", name: "VS Code", group: "ai", ai: "vscode", text: "Use Workloop from agent mode in VS Code.", ways: [{ key: "oauth", label: "Sign in with Workloop" }] },
  { id: "antigravity", brand: "antigravity", name: "Antigravity", group: "ai", ai: "antigravity", text: "Let Antigravity's agents read and update tickets and docs.", ways: [{ key: "oauth", label: "Sign in with Workloop" }] },
  { id: "github", brand: "github", name: "GitHub", group: "code", text: "Link commits, branches and pull requests to tickets; merged PRs can close them.", ways: [{ key: "repo", label: "Repository webhook" }] },
  { id: "bitbucket", brand: "bitbucket", name: "Bitbucket Cloud", group: "code", text: "Link commits, branches and pull requests to tickets from Bitbucket Cloud.", ways: [{ key: "repo", label: "Repository webhook" }] },
  { id: "slack", brand: "slack", name: "Slack", group: "chat", channel: "slack", chatApp: "slack", text: "Post ticket and sprint updates to a channel, and create tickets from Slack.", ways: [{ key: "channel", label: "Channel updates" }, { key: "app", label: "Slack app" }] },
  { id: "teams", brand: "teams", name: "Microsoft Teams", group: "chat", channel: "teams", chatApp: "teams", text: "Post updates to a Teams channel, and create tickets from Teams.", ways: [{ key: "channel", label: "Channel updates" }, { key: "app", label: "Teams app" }] },
  { id: "discord", brand: "discord", name: "Discord", group: "chat", channel: "discord", text: "Post ticket and sprint updates to a Discord channel.", ways: [{ key: "channel", label: "Channel updates" }] },
  { id: "google_chat", brand: "google_chat", name: "Google Chat", group: "chat", channel: "google_chat", text: "Post updates to a Google Chat space, one thread per ticket.", ways: [{ key: "channel", label: "Channel updates" }] },
  { id: "intercom", brand: "intercom", name: "Intercom", group: "chat", chatApp: "intercom", text: "Turn support conversations into tickets and show their status in Intercom.", ways: [{ key: "app", label: "Intercom app" }] },
  { id: "webhook", brand: "webhook", name: "Webhooks", group: "dev", channel: "webhook", text: "Send signed JSON events to your own server.", ways: [{ key: "channel", label: "Signed JSON" }] },
];

const GROUPS: { id: Group | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "ai", label: "AI apps" },
  { id: "code", label: "Code" },
  { id: "chat", label: "Chat and support" },
  { id: "dev", label: "Developers" },
];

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

function StatusDot({ s }: { s: State }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs", s.tone === "on" ? "font-medium text-foreground" : "text-muted-foreground")}>
      <span aria-hidden className={cn("size-1.5 rounded-full", s.tone === "on" ? "bg-foreground" : s.tone === "off" ? "border border-muted-foreground/60" : "bg-muted-foreground/40")} />
      {s.label}
    </span>
  );
}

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
  const tokens = useQuery({
    queryKey: ["profile", "tokens"],
    queryFn: ({ signal }) => get<{ tokens: { revoked_at: string | null; expires_at: string | null }[]; access: { enabled: boolean; allowed: boolean } }>("/profile/tokens", signal),
  });
  const apps = useConnectedApps();
  const [group, setGroup] = useState<Group | "all">("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  // The side panel: which app, and whether to open its "add" window straight away (a card's shortcut).
  const [open, setOpen] = useState<{ id: string; add: boolean } | null>(null);
  const oneClick = useOneClick();

  const state = useMemo(() => {
    const out = new Map<string, State>();
    const mine = (apps.data?.apps ?? []).map((a) => brandForApp(a.app_name));
    const access = tokens.data?.access;
    for (const a of INTEGRATIONS) {
      const done = new Set<string>();
      if (a.group === "ai") {
        const n = mine.filter((b) => b === a.brand).length;
        if (n) done.add("oauth");
        if (n) out.set(a.id, { label: "Connected", tone: "on", done, count: n > 1 ? plural(n, "connection", "connections") : undefined });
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
      const label = done.size ? (done.size === a.ways.length || a.ways.length === 1 ? "Connected" : "Partly set up") : "Not connected";
      out.set(a.id, { label, tone: done.size ? "on" : "off", done, count: counts.join(" · ") || undefined, warn });
    }
    return out;
  }, [apps.data, tokens.data, repos.data, channels.data, chatApps.data]);

  const isOn = (a: App) => state.get(a.id)?.tone === "on";
  const inGroup = INTEGRATIONS.filter((a) => group === "all" || a.group === group);
  const shown = inGroup.filter((a) => status === "all" || (status === "connected" ? isOn(a) : !isOn(a)));
  const connected = INTEGRATIONS.filter(isOn).length;
  const openApp = open ? INTEGRATIONS.find((a) => a.id === open.id) ?? null : null;
  const show = (a: App, add = false) => setOpen({ id: a.id, add });

  /** A card's shortcut button. The whole card opens the side panel too. */
  const action = (a: App) => {
    if (a.ai) {
      const ai = a.ai;
      if (ai === "claude" || ai === "chatgpt") {
        // Claude and ChatGPT need a few steps on their side, so Connect shows them first, with a button to open the app.
        return <Button size="sm" variant="outline" onClick={() => show(a)} data-testid={`connect-${ai}`}>Connect</Button>;
      }
      return (
        <Button size="sm" variant="outline" onClick={() => { void oneClick(ai); if (ai === "antigravity" || ai === "claude-code") show(a); }}>
          {ONE_CLICK_LABEL[ai]}
        </Button>
      );
    }
    if (a.group === "code") {
      if (!canManage) return <span className="text-xs text-muted-foreground">A project admin sets it up</span>;
      return <Button size="sm" variant="outline" onClick={() => show(a, true)} data-testid={`setup-${a.id}`}>{isOn(a) ? "Add repository" : "Set up"}</Button>;
    }
    if (a.channel) {
      if (channels.data && !channels.data.can_manage) return <span className="text-xs text-muted-foreground">A project admin sets it up</span>;
      return <Button size="sm" variant="outline" onClick={() => show(a, true)} data-testid={`setup-${a.id}`}>{a.id === "webhook" ? "Add webhook" : "Add channel"}</Button>;
    }
    if (isSettingsAdmin) return <Button size="sm" variant="outline" asChild><Link href="/settings/chat-apps">Set up</Link></Button>;
    return <span className="text-xs text-muted-foreground">An admin sets it up</span>;
  };

  const chip = (on: boolean, label: string, n: number, onClick: () => void, key: string) => (
    <button
      key={key}
      role="tab"
      aria-selected={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs transition-colors",
        on ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
      <span className={cn("tabular-nums", on ? "text-background/70" : "text-muted-foreground/70")}>{n}</span>
    </button>
  );

  return (
    <section aria-labelledby="int-title" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 id="int-title" className="text-lg font-semibold tracking-tight">Integrations</h1>
          <p className="mt-0.5 text-[13px] text-muted-foreground">Connect AI apps, code, chat and support tools to Workloop. Open a card to set it up or see its details.</p>
        </div>
        <div className="flex gap-2" data-testid="integrations-count">
          <div className="rounded-lg border bg-card px-3 py-1.5 text-right">
            <p className="text-lg leading-tight font-semibold tabular-nums">{INTEGRATIONS.length}</p>
            <p className="text-[11px] text-muted-foreground">apps supported</p>
          </div>
          <div className="rounded-lg border bg-card px-3 py-1.5 text-right">
            <p className="text-lg leading-tight font-semibold tabular-nums">{connected}</p>
            <p className="text-[11px] text-muted-foreground">connected</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div role="tablist" aria-label="Filter by kind" className="flex flex-wrap gap-1.5">
          {GROUPS.map((g) => chip(group === g.id, g.label, g.id === "all" ? INTEGRATIONS.length : INTEGRATIONS.filter((a) => a.group === g.id).length, () => setGroup(g.id), g.id))}
        </div>
        <span aria-hidden className="hidden h-5 w-px bg-border sm:block" />
        <div role="tablist" aria-label="Filter by status" className="flex flex-wrap gap-1.5">
          {chip(status === "connected", "Connected", inGroup.filter(isOn).length, () => setStatus(status === "connected" ? "all" : "connected"), "connected")}
          {chip(status === "not", "Not connected", inGroup.filter((a) => !isOn(a)).length, () => setStatus(status === "not" ? "all" : "not"), "not")}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-[13px] text-muted-foreground">
          {status === "connected" ? "Nothing connected here yet. Open a card to set one up." : "Everything here is connected."}
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((a) => {
            const s = state.get(a.id)!;
            return (
              <li
                key={a.id}
                role="button"
                tabIndex={0}
                aria-label={`${a.name}: ${s.label}. Open details`}
                onClick={() => show(a)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(a); }
                }}
                className="flex cursor-pointer flex-col rounded-xl border bg-card p-4 text-left transition-colors outline-none hover:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring"
                data-testid={`integration-${a.id}`}
              >
                <div className="flex items-start gap-3">
                  <BrandTile brand={a.brand} />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-semibold">{a.name}</h3>
                    <StatusDot s={s} />
                  </div>
                </div>
                <p className="mt-3 flex-1 text-[13px] leading-relaxed text-muted-foreground">{a.text}</p>
                {s.count || s.warn ? (
                  <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" data-testid={`integration-${a.id}-summary`}>
                    {s.count ? <span className="text-foreground">{s.count}</span> : null}
                    {s.warn ? (
                      <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400"><AlertTriangle className="size-3" aria-hidden /> {s.warn}</span>
                    ) : null}
                  </p>
                ) : null}
                <div className="mt-3 flex flex-col gap-2">
                  <div className="flex min-w-0 flex-wrap gap-1">
                    {a.ways.map((w) => (
                      <Badge key={w.key} variant="outline" className="h-5 gap-1 px-1.5 text-[11px] font-normal">
                        {s.done.has(w.key) ? <Check className="size-3" aria-label="set up" /> : null}
                        {w.label}
                      </Badge>
                    ))}
                  </div>
                  {/* Shortcuts: a click here does its own job and doesn't also open the panel. */}
                  <div className="flex justify-end" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>{action(a)}</div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex items-center gap-2 pt-2 text-xs text-muted-foreground">
        <ArrowRight className="size-3.5" aria-hidden />
        AI apps work across the whole workspace. Repositories and channels are set up for this project.
      </div>

      <IntegrationPanel
        app={openApp}
        startAdding={!!open?.add}
        onAddClosed={() => setOpen((o) => (o ? { ...o, add: false } : o))}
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
function IntegrationPanel({ app, state, startAdding, onAddClosed, onClose, projectKey, canManage, isSettingsAdmin }: {
  app: App | null;
  state: State | null;
  startAdding: boolean;
  onAddClosed: () => void;
  onClose: () => void;
  projectKey: string;
  canManage: boolean;
  isSettingsAdmin: boolean;
}) {
  return (
    <Sheet open={!!app} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-xl" data-testid="integration-panel">
        {app && state ? (
          <>
            <div className="flex items-start gap-3 border-b p-5 pr-12">
              <BrandTile brand={app.brand} className="size-10" />
              <div className="min-w-0 flex-1">
                <SheetTitle className="text-base">{app.name}</SheetTitle>
                <StatusDot s={state} />
                <SheetDescription className="mt-1.5 text-[13px]">{app.text}</SheetDescription>
                {state.warn ? (
                  <p className="mt-2 inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400"><AlertTriangle className="size-3.5" aria-hidden /> {state.warn}. Check the list below.</p>
                ) : null}
              </div>
            </div>
            <div className="min-w-0 space-y-6 p-5">
              {app.ai ? <AiPanel app={app} state={state} /> : null}
              {app.group === "code" ? (
                <PanelSection title="Repositories in this project">
                  <GithubConnections
                    projectKey={projectKey}
                    canManage={canManage}
                    provider={app.id === "bitbucket" ? "bitbucket" : "github"}
                    embedded
                    startAdding={startAdding}
                    onAddClosed={onAddClosed}
                  />
                </PanelSection>
              ) : null}
              {app.channel ? (
                <PanelSection title={app.channel === "webhook" ? "Webhooks in this project" : "Channel updates in this project"}>
                  <NotificationChannels
                    scope={{ project: projectKey }}
                    embedded
                    kind={app.channel}
                    addKind={startAdding ? app.channel : null}
                    onAddClosed={onAddClosed}
                  />
                </PanelSection>
              ) : null}
              {app.chatApp ? <ChatAppBlock app={app} state={state} isSettingsAdmin={isSettingsAdmin} /> : null}
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function PanelSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 space-y-3">
      <h3 className="text-[13px] font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function AiPanel({ app, state }: { app: App; state: State }) {
  const ai = app.ai!;
  const guide = <SetupGuide app={ai} only />;
  if (state.tone === "on") {
    return (
      <>
        <PanelSection title="Your connections">
          <p className="text-xs text-muted-foreground">These are yours and work in every project. Remove one and it stops at once.</p>
          <ConnectedAppsList brand={app.brand} />
        </PanelSection>
        <details className="rounded-lg border px-3 py-2">
          <summary className="cursor-pointer text-[13px] font-medium select-none">Connect {app.name} on another device</summary>
          <div className="min-w-0">{guide}</div>
        </details>
      </>
    );
  }
  return (
    <PanelSection title={`Connect ${app.name} to Workloop`}>
      <p className="text-xs text-muted-foreground">
        {state.tone === "muted"
          ? state.label === "Off for you"
            ? "The AI connection is turned off for you in this workspace. Ask a workspace admin."
            : "The AI connection is off in this workspace. An admin turns it on in Settings › AI connection."
          : `${app.name} asks you to sign in with Workloop in your browser, and you choose what it may do. No token needed.`}
      </p>
      <div className="min-w-0">{guide}</div>
    </PanelSection>
  );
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
      <div className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="text-[13px]">{CHAT_APP_TEXT[kind]}</p>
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

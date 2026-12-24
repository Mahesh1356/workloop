"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { get } from "@/lib/client/api";
import { useMe } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";
import { ONE_CLICK_LABEL, SetupGuide, brandForApp, useConnectedApps, useOneClick, type AiAppId } from "@/components/settings/ai-connection";
import { BrandTile, type Brand } from "./brand-logo";
import { useConnections } from "./hooks";
import { useChannels, type ChannelKind } from "./channel-hooks";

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

/** A setup the page opens in a window: a repository webhook or a notification channel. */
export type SetupRequest = { kind: "repo"; provider: "github" | "bitbucket" } | { kind: "channel"; channel: ChannelKind };

type State = { label: string; tone: "on" | "off" | "muted"; done: Set<string> };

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
export function IntegrationsOverview({ projectKey, canManage, onSetUp }: { projectKey: string; canManage: boolean; onSetUp: (r: SetupRequest) => void }) {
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
  const [setup, setSetup] = useState<App | null>(null);
  const oneClick = useOneClick();

  const state = useMemo(() => {
    const out = new Map<string, State>();
    const myBrands = new Set((apps.data?.apps ?? []).map((a) => brandForApp(a.app_name)));
    const access = tokens.data?.access;
    for (const a of INTEGRATIONS) {
      const done = new Set<string>();
      if (a.group === "ai") {
        if (myBrands.has(a.brand)) done.add("oauth");
        if (done.size) out.set(a.id, { label: "Connected", tone: "on", done });
        else if (access && !access.enabled) out.set(a.id, { label: "Off in this workspace", tone: "muted", done });
        else if (access && !access.allowed) out.set(a.id, { label: "Off for you", tone: "muted", done });
        else out.set(a.id, { label: "Not connected", tone: "off", done });
        continue;
      }
      if (a.group === "code") {
        const conns = repos.data?.connections ?? [];
        if (conns.some((c) => (c.provider ?? "github") === a.id)) done.add("repo");
      }
      if (a.channel && (channels.data?.channels ?? []).some((c) => c.kind === a.channel && c.enabled)) done.add("channel");
      if (a.chatApp && (chatApps.data?.apps ?? []).some((x) => x.provider === a.chatApp && x.enabled)) done.add("app");
      out.set(a.id, done.size ? { label: done.size === a.ways.length || a.ways.length === 1 ? "Connected" : "Partly set up", tone: "on", done } : { label: "Not connected", tone: "off", done });
    }
    return out;
  }, [apps.data, tokens.data, repos.data, channels.data, chatApps.data]);

  const shown = INTEGRATIONS.filter((a) => group === "all" || a.group === group);
  const connected = INTEGRATIONS.filter((a) => state.get(a.id)?.tone === "on").length;

  const action = (a: App) => {
    if (a.ai) {
      const ai = a.ai;
      return (
        <span className="flex shrink-0 gap-1">
          {ai === "claude" || ai === "chatgpt" ? null : (
            <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setSetup(a)}>Steps</Button>
          )}
          {ai === "claude" || ai === "chatgpt" ? (
            // Claude and ChatGPT need a few steps on their side, so Connect shows them first, with a button to open the app.
            <Button size="sm" variant="outline" onClick={() => setSetup(a)} data-testid={`connect-${ai}`}>Connect</Button>
          ) : (
            <Button size="sm" variant="outline" onClick={() => { void oneClick(ai); if (ai === "antigravity" || ai === "claude-code") setSetup(a); }}>
              {ONE_CLICK_LABEL[ai]}
            </Button>
          )}
        </span>
      );
    }
    if (a.group === "code") {
      if (!canManage) return <span className="text-xs text-muted-foreground">A project admin sets it up</span>;
      const provider = a.id === "bitbucket" ? "bitbucket" : "github";
      return <Button size="sm" variant="outline" onClick={() => onSetUp({ kind: "repo", provider })} data-testid={`setup-${a.id}`}>Set up</Button>;
    }
    if (a.channel) {
      if (channels.data && !channels.data.can_manage) return <span className="text-xs text-muted-foreground">A project admin sets it up</span>;
      const channel = a.channel;
      return <Button size="sm" variant="outline" onClick={() => onSetUp({ kind: "channel", channel })} data-testid={`setup-${a.id}`}>{a.id === "webhook" ? "Add webhook" : "Add channel"}</Button>;
    }
    if (isSettingsAdmin) return <Button size="sm" variant="outline" asChild><Link href="/settings/chat-apps">Set up</Link></Button>;
    return <span className="text-xs text-muted-foreground">An admin sets it up</span>;
  };

  return (
    <section aria-labelledby="int-title" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 id="int-title" className="text-lg font-semibold tracking-tight">Integrations</h1>
          <p className="mt-0.5 text-[13px] text-muted-foreground">Connect AI apps, code, chat and support tools to Workloop.</p>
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

      <div role="tablist" aria-label="Filter integrations" className="flex flex-wrap gap-1.5">
        {GROUPS.map((g) => {
          const n = g.id === "all" ? INTEGRATIONS.length : INTEGRATIONS.filter((a) => a.group === g.id).length;
          const on = group === g.id;
          return (
            <button
              key={g.id}
              role="tab"
              aria-selected={on}
              onClick={() => setGroup(g.id)}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs transition-colors",
                on ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {g.label}
              <span className={cn("tabular-nums", on ? "text-background/70" : "text-muted-foreground/70")}>{n}</span>
            </button>
          );
        })}
      </div>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((a) => {
          const s = state.get(a.id)!;
          return (
            <li key={a.id} className="flex flex-col rounded-xl border bg-card p-4" data-testid={`integration-${a.id}`}>
              <div className="flex items-start gap-3">
                <BrandTile brand={a.brand} />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-semibold">{a.name}</h3>
                  <StatusDot s={s} />
                </div>
              </div>
              <p className="mt-3 flex-1 text-[13px] leading-relaxed text-muted-foreground">{a.text}</p>
              <div className="mt-3 flex flex-col gap-2">
                <div className="flex min-w-0 flex-wrap gap-1">
                  {a.ways.map((w) => (
                    <Badge key={w.key} variant="outline" className="h-5 gap-1 px-1.5 text-[11px] font-normal">
                      {s.done.has(w.key) ? <Check className="size-3" aria-label="set up" /> : null}
                      {w.label}
                    </Badge>
                  ))}
                </div>
                <div className="flex justify-end">{action(a)}</div>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="flex items-center gap-2 pt-2 text-xs text-muted-foreground">
        <ArrowRight className="size-3.5" aria-hidden />
        AI apps work across the whole workspace. Repositories and channel updates below are set up per project.
      </div>

      <Dialog open={!!setup} onOpenChange={(o) => !o && setSetup(null)}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Connect {setup?.name} to Workloop</DialogTitle>
            <DialogDescription>
              {setup?.name} asks you to sign in with Workloop in your browser, and you choose what it may do. No token needed.
            </DialogDescription>
          </DialogHeader>
          {setup?.ai ? <div className="min-w-0"><SetupGuide app={setup.ai} only /></div> : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}

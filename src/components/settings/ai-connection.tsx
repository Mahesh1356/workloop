"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Code2, Copy, ExternalLink, Eye, Info, KeyRound, MessagesSquare, Plug, Plus, ShieldCheck, Terminal, Trash2, TriangleAlert, User, UsersRound, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { AppCardGridSkeleton, SectionCardSkeleton } from "@/components/app/skeletons";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ButtonSpinner } from "@/components/common/pending-button";
import { UserAvatar } from "@/components/common/user-avatar";
import { errorText } from "@/lib/client/action-toast";
import { del, get, patch, post, put } from "@/lib/client/api";
import { relativeTime } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { AI_KIND_LABEL, AI_PROVIDERS, AI_SCOPE_LABEL, CODEX_LOGIN, CONNECTOR_PAGES, OTHER_AI_PROVIDER, claudeCodeCommand, codexCommand, installLink, type AiKind, type AiProvider, type AiSetupId, type AiSurface } from "@/lib/shared/ai-apps";
import { BrandLogo, BrandTile, type Brand } from "@/components/integrations/brand-logo";
import { AppCard, AppPanel, PanelSection, type CardStatus } from "@/components/integrations/app-cards";
import { useAdminPeople, useTeams } from "./hooks";
import { Section, SettingRow, SettingsPage, StatusPill } from "./settings-nav";
import { ACCENT, TONE } from "@/lib/shared/tones";

/* ----------------------------------------------------------------------------
 * Shared bits
 * ------------------------------------------------------------------------- */

type Access = { enabled: boolean; read_only: boolean; allowed: boolean };
type Token = { id: string; name: string; prefix: string; scopes: ("read" | "write" | "delete")[]; created_at: string; last_used_at: string | null; expires_at: string | null; revoked_at: string | null };

const TOKEN_PLACEHOLDER = "YOUR_WORKLOOP_TOKEN";

function serverUrl() {
  return typeof window === "undefined" ? "/api/mcp" : `${window.location.origin}/api/mcp`;
}

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
    } catch {
      toast.error("Couldn't copy. Select the text and copy it yourself.");
    }
  };
  return { copied, copy };
}

function CopyField({ value, label, mono = true }: { value: string; label: string; mono?: boolean }) {
  const { copied, copy } = useCopy();
  return (
    <div className="flex min-w-0 items-center gap-2">
      <code className={cn("min-w-0 flex-1 truncate rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs", !mono && "font-sans")}>{value}</code>
      <Button type="button" size="sm" variant="outline" onClick={() => copy("v", value)} aria-label={`Copy ${label}`}>
        {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

function CodeBlock({ code, label }: { code: string; label: string }) {
  const { copied, copy } = useCopy();
  return (
    <div className="relative">
      <pre className="rounded-xl border bg-muted/40 p-3 pr-24 text-xs leading-relaxed whitespace-pre-wrap break-all">{code}</pre>
      <Button type="button" size="sm" variant="outline" className="absolute top-2 right-2 h-7" onClick={() => copy("c", code)} aria-label={`Copy ${label}`}>
        {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

/** The AI apps with setup steps, in the order they're shown. */
export const AI_APPS = [
  { id: "claude", name: "Claude", brand: "claude" },
  { id: "chatgpt", name: "ChatGPT", brand: "chatgpt" },
  { id: "claude-code", name: "Claude Code", brand: "claude_code" },
  { id: "codex", name: "Codex", brand: "codex" },
  { id: "cursor", name: "Grok Build (Cursor)", brand: "cursor" },
  { id: "vscode", name: "VS Code", brand: "vscode" },
  { id: "antigravity", name: "Antigravity", brand: "antigravity" },
  { id: "other", name: "Other apps", brand: "mcp" },
] as const satisfies readonly { id: string; name: string; brand: Brand }[];
export type AiAppId = (typeof AI_APPS)[number]["id"];
// The shared list of setup ids and this one must name the same apps.
const _sameApps: [AiAppId, AiSetupId] extends [AiSetupId, AiAppId] ? true : never = true;
void _sameApps;

export { CONNECTOR_PAGES, installLink, claudeCodeCommand, codexCommand };

/**
 * The fastest way to start connecting each app: an install link where the app
 * has one, otherwise copy the address and open the app's connector page.
 * Returns what to tell the person, or null when the link speaks for itself.
 */
export function useOneClick() {
  return async (app: AiAppId) => {
    const url = serverUrl();
    if (app === "cursor" || app === "vscode") {
      window.location.href = installLink(app, url);
      return;
    }
    const text = app === "claude-code" ? claudeCodeCommand(url) : app === "codex" ? codexCommand(url) : url;
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = false;
    }
    if (app === "claude" || app === "chatgpt") {
      window.open(CONNECTOR_PAGES[app], "_blank", "noopener,noreferrer");
      const where = app === "claude" ? "In Claude, press Add, then Add custom connector" : "In ChatGPT, press +, then Add custom MCP server";
      if (copied) toast.success(`Address copied. ${where}, and paste it.`);
      else toast.message(`Copy your Workloop address first. ${where}, and paste it.`);
    } else if (app === "codex") {
      if (copied) toast.success(`Command copied. Run it, then run ${CODEX_LOGIN} to sign in.`);
      else toast.error("Couldn't copy. Select the command and copy it yourself.");
    } else if (app === "claude-code") {
      if (copied) toast.success("Command copied. Run it, then type /mcp in Claude Code to sign in.");
      else toast.error("Couldn't copy. Select the command and copy it yourself.");
    } else if (copied) {
      toast.success("Address copied.");
    }
  };
}

/** Apps whose steps already hold the address (in the command or the install link), so a one-app guide skips the separate field. */
const ADDRESS_IN_STEPS = new Set<AiAppId>(["claude", "chatgpt", "claude-code", "codex", "cursor", "vscode"]);

/** The main button for each app, with words that say what one press does. */
export const ONE_CLICK_LABEL: Record<AiAppId, string> = {
  claude: "Open Claude",
  chatgpt: "Open ChatGPT",
  "claude-code": "Copy command",
  codex: "Copy command",
  cursor: "Add to Grok Build",
  vscode: "Add to VS Code",
  antigravity: "Copy address",
  other: "Copy address",
};

function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="grid min-w-0 gap-4">
      {items.map((it, i) => (
        <li key={i} className="relative flex min-w-0 gap-3">
          {i < items.length - 1 ? <span aria-hidden className="absolute top-7 -bottom-3 left-[11px] w-px bg-border" /> : null}
          <span className="relative flex size-6 shrink-0 items-center justify-center rounded-full border bg-background text-2xs font-semibold text-foreground tabular-nums">{i + 1}</span>
          <div className="min-w-0 flex-1 pt-0.5 leading-relaxed text-muted-foreground">{it}</div>
        </li>
      ))}
    </ol>
  );
}

/** A short side note under the steps: grey, or amber when something won't work. */
function Note({ warn = false, children }: { warn?: boolean; children: React.ReactNode }) {
  const Icon = warn ? TriangleAlert : Info;
  return (
    <div className={cn("flex gap-2.5 rounded-lg px-3 py-2.5 text-xs leading-relaxed", warn ? "border border-warning/30 bg-warning/5 text-foreground" : "bg-muted/60 text-muted-foreground")}>
      <Icon className={cn("mt-px size-3.5 shrink-0", warn ? "text-warning" : "text-muted-foreground")} aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

const B = ({ children }: { children: React.ReactNode }) => <span className="font-medium text-foreground">{children}</span>;

function OneClick({ app }: { app: AiAppId }) {
  const go = useOneClick();
  const external = app === "claude" || app === "chatgpt";
  const install = app === "cursor" || app === "vscode";
  return (
    <Button type="button" size="sm" onClick={() => void go(app)} data-testid={`one-click-${app}`}>
      {install ? <Plus /> : external ? null : <Copy />}
      {ONE_CLICK_LABEL[app]}
      {external ? <ExternalLink className="opacity-70" /> : null}
    </Button>
  );
}

/** A token instead of signing in, for apps or networks where the browser sign-in doesn't work. */
function TokenFallback({ token, children }: { token?: string | null; children: React.ReactNode }) {
  return (
    <details className="rounded-xl border px-3 py-2" open={!!token}>
      <summary className="cursor-pointer text-ui font-medium select-none">Use an access token instead</summary>
      <div className="space-y-2 pt-2">
        {!token ? <p className="text-muted-foreground">Make a token in <B>Settings › Profile › AI connection</B>, then replace {TOKEN_PLACEHOLDER} below with it.</p> : null}
        {children}
      </div>
    </details>
  );
}

/**
 * Setup for each AI app. Every app listed signs in with Workloop in the
 * browser, so no token is needed; a token stays as the fallback for editors.
 */
/**
 * Setup steps for each AI app. With `only`, it shows just that app's steps and
 * no list of other apps (the Integrations tab opens it for the app you picked).
 */
export function SetupGuide({ token, app = "claude", only = false }: { token?: string | null; app?: AiAppId; only?: boolean }) {
  const url = serverUrl();
  const t = token || TOKEN_PLACEHOLDER;
  const claudeCodeToken = `claude mcp add --transport http --scope user workloop ${url} \\\n  --header "Authorization: Bearer ${t}"`;
  const codexToken = `export WORKLOOP_TOKEN="${t}"\ncodex mcp add workloop --url ${url} --bearer-token-env-var WORKLOOP_TOKEN`;
  const cursor = JSON.stringify({ mcpServers: { workloop: { url, headers: { Authorization: `Bearer ${t}` } } } }, null, 2);
  const vscode = JSON.stringify({ servers: { workloop: { type: "http", url, headers: { Authorization: `Bearer ${t}` } } } }, null, 2);
  const antigravity = JSON.stringify({ mcpServers: { workloop: { serverUrl: url, headers: { Authorization: `Bearer ${t}` } } } }, null, 2);
  const allow = <>Workloop opens in your browser: sign in if asked, choose what the app may do and press <B>Allow</B>.</>;
  const local = typeof window !== "undefined" && /^(localhost|127\.|\[::1\])/.test(window.location.hostname);
  return (
    <div className={cn("min-w-0 space-y-4 text-ui", only ? "pt-1" : "py-4")}>
      {only && ADDRESS_IN_STEPS.has(app) ? null : (
        <div className="space-y-1.5">
          <Label>Server address</Label>
          <CopyField value={url} label="server address" />
        </div>
      )}
      <Tabs {...(only ? { value: app } : { defaultValue: app })} className="min-w-0">
        {only ? null : (
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-0.5">
            {AI_APPS.map((a) => (
              <TabsTrigger key={a.id} value={a.id} className="gap-1.5">
                <BrandLogo brand={a.brand} className="size-3.5" />
                {a.name}
              </TabsTrigger>
            ))}
          </TabsList>
        )}
        <TabsContent value="claude" className="space-y-3 pt-2">
          <Steps
            items={[
              <>
                Copy your Workloop address:
                <div className="mt-2"><CopyField value={url} label="Workloop address" /></div>
              </>,
              <>
                Open Claude&apos;s connectors page in a new tab:
                <div className="mt-2"><OneClick app="claude" /></div>
              </>,
              <>In Claude, press <B>Add</B> at the top right and choose <B>Add custom connector</B>. Paste the address and press <B>Continue</B>.</>,
              <>Keep the name <B>Workloop</B>, check that sign-in is set to <B>OAuth</B>, and press <B>Add</B>.</>,
              <>Find <B>Workloop</B> in your list and press <B>Connect</B>. {allow}</>,
            ]}
          />
          <Note>Works in Claude on the web, Claude Desktop and the phone app. On Team and Enterprise plans an Owner adds it once in <B>Organization settings › Connectors</B> (<B>Add › Custom › Web</B>), then each person finds Workloop in their list and presses <B>Connect</B>.</Note>
        </TabsContent>
        <TabsContent value="chatgpt" className="space-y-3 pt-2">
          <Steps
            items={[
              <>
                Copy your Workloop address:
                <div className="mt-2"><CopyField value={url} label="Workloop address" /></div>
              </>,
              <>
                Open ChatGPT&apos;s plugins page in a new tab:
                <div className="mt-2"><OneClick app="chatgpt" /></div>
              </>,
              <>In ChatGPT, press <B>+</B> and choose <B>Add custom MCP server</B>. Name it <B>Workloop</B> and paste the address under <B>Connection</B>.</>,
              <>Choose <B>OAuth</B> for sign-in, tick <B>I understand and want to continue</B>, and press <B>Create as a plugin</B>.</>,
              <>When ChatGPT asks, sign in to Workloop, choose what ChatGPT may do and press <B>Allow</B>.</>,
            ]}
          />
          <Note>Works in ChatGPT on the web. On Business, Enterprise and Edu plans, an admin or owner adds it. On other plans ChatGPT may let the app only read.</Note>
        </TabsContent>
        <TabsContent value="claude-code" className="space-y-3 pt-2">
          <OneClick app="claude-code" />
          <Steps
            items={[
              <>
                Run the copied command in a terminal:
                <CodeBlock code={claudeCodeCommand(url)} label="Claude Code command" />
              </>,
              <>In Claude Code, type <code>/mcp</code>, pick <B>workloop</B> and choose <B>Authenticate</B>. {allow}</>,
            ]}
          />
          <TokenFallback token={token}>
            <CodeBlock code={claudeCodeToken} label="Claude Code command with a token" />
          </TokenFallback>
        </TabsContent>
        <TabsContent value="codex" className="space-y-3 pt-2">
          <OneClick app="codex" />
          <Steps
            items={[
              <>
                Run the copied command in a terminal:
                <CodeBlock code={codexCommand(url)} label="Codex command" />
              </>,
              <>
                Then sign in:
                <CodeBlock code={CODEX_LOGIN} label="Codex sign-in command" />
                {allow}
              </>,
              <>Codex in the terminal, the editor extension and the Codex app share this setup.</>,
            ]}
          />
          <TokenFallback token={token}>
            <CodeBlock code={codexToken} label="Codex commands with a token" />
          </TokenFallback>
        </TabsContent>
        <TabsContent value="cursor" className="space-y-3 pt-2">
          <OneClick app="cursor" />
          <Steps
            items={[
              <>The button opens Grok Build (formerly Cursor) and asks to install Workloop. Press <B>Install</B>.</>,
              <>When Workloop shows as needing a sign-in, press it. {allow}</>,
            ]}
          />
          <TokenFallback token={token}>
            <p className="text-muted-foreground">Add this to <code>~/.cursor/mcp.json</code>:</p>
            <CodeBlock code={cursor} label="Grok Build config" />
          </TokenFallback>
        </TabsContent>
        <TabsContent value="vscode" className="space-y-3 pt-2">
          <OneClick app="vscode" />
          <Steps
            items={[
              <>The button opens VS Code and asks to install Workloop. Press <B>Install</B>.</>,
              <>VS Code asks to sign in the first time it uses Workloop. {allow}</>,
            ]}
          />
          <TokenFallback token={token}>
            <p className="text-muted-foreground">Add this to <code>.vscode/mcp.json</code> in your project:</p>
            <CodeBlock code={vscode} label="VS Code config" />
          </TokenFallback>
        </TabsContent>
        <TabsContent value="antigravity" className="space-y-3 pt-2">
          <OneClick app="antigravity" />
          <Steps
            items={[
              <>Antigravity has no install link yet. In the Antigravity app open <B>Plugins › Installed › MCP Servers</B>, press <B>+</B>, then <B>+ Custom</B>.</>,
              <>Paste the address as the <B>Server URL</B>, press <B>Continue</B> and <B>Add</B>.</>,
              <>Press <B>Authenticate</B> next to Workloop. {allow} Then copy the code Antigravity shows into its <B>Enter authorization code</B> box.</>,
            ]}
          />
          <TokenFallback token={token}>
            <p className="text-muted-foreground">Add this to <code>~/.gemini/config/mcp_config.json</code> (agent panel <B>… › MCP Servers › Manage MCP Servers › View raw config</B>):</p>
            <CodeBlock code={antigravity} label="Antigravity config" />
          </TokenFallback>
        </TabsContent>
        <TabsContent value="other" className="space-y-2 pt-2 text-muted-foreground">
          <OneClick app="other" />
          <p>Any MCP app that supports remote servers over HTTP (Streamable HTTP) works. Apps that support OAuth sign-in need only the address; others take the header <code>Authorization: Bearer &lt;token&gt;</code> with a token from your profile.</p>
        </TabsContent>
      </Tabs>
      {local && (!only || app === "claude" || app === "chatgpt") ? <Note warn>Claude and ChatGPT reach Workloop from the internet, so they can&apos;t connect to a copy running on this computer (localhost). Use your deployed site&apos;s address.</Note> : null}
      <div className="flex gap-2.5 rounded-lg bg-muted/60 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-px size-3.5 shrink-0" aria-hidden />
        <p className="min-w-0">The AI works as you, sees only what you can see, and stays within what you allowed (read, write, delete) and the admin&apos;s switches. Remove an app any time in Settings › Profile › Connected apps.</p>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------------------
 * Profile: apps that signed in with Workloop
 * ------------------------------------------------------------------------- */

type ConnectedApp = { id: string; app_name: string; redirect_host: string; scopes: ("read" | "write" | "delete")[]; created_at: string; last_used_at: string | null };
export const appsKey = ["profile", "apps"] as const;

export function useConnectedApps() {
  return useQuery({ queryKey: appsKey, queryFn: ({ signal }) => get<{ apps: ConnectedApp[] }>("/profile/apps", signal) });
}

/** Which logo goes with an app that signed in, from the name it gave. */
export function brandForApp(name: string): Brand {
  const n = name.toLowerCase();
  if (n.includes("claude code")) return "claude_code";
  if (n.includes("claude")) return "claude";
  if (n.includes("codex")) return "codex";
  if (n.includes("chatgpt") || n.includes("openai")) return "chatgpt";
  if (n.includes("cursor") || n.includes("grok")) return "cursor";
  if (n.includes("antigravity")) return "antigravity";
  if (n.includes("visual studio code") || n.includes("vs code") || n.includes("vscode")) return "vscode";
  return "mcp";
}

/** Profile › Connected apps: AI apps that signed in with Workloop, each with Remove. */
export function ConnectedAppsSection() {
  return (
    <Section
      id="connected-apps"
      title="Connected apps"
      description="AI apps such as Claude and ChatGPT that you allowed with “Sign in with Workloop”. Remove one and it stops at once."
    >
      <ConnectedAppsList />
    </Section>
  );
}

/** Your apps that signed in with Workloop, each with Remove. With `brand`, only that app's. */
export function ConnectedAppsList({ brand, empty }: { brand?: Brand; empty?: React.ReactNode }) {
  const qc = useQueryClient();
  const q = useConnectedApps();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => del(`/profile/apps/${id}`),
    onMutate: (id) => setRemoving(id),
    onSuccess: () => toast.success("App removed. It can't reach Workloop any more."),
    onError: (e) => toast.error(errorText(e, "Couldn't remove the app")),
    onSettled: () => { setRemoving(null); void qc.invalidateQueries({ queryKey: appsKey }); },
  });
  const apps = (q.data?.apps ?? []).filter((a) => !brand || brandForApp(a.app_name) === brand);
  return (
    <>
      {q.isPending ? (
        <Skeleton className="my-4 h-14 rounded-lg" />
      ) : (
        <ul className="divide-y" aria-label="Connected apps">
          {apps.map((a) => (
            <li key={a.id} className={cn("flex items-center gap-3 py-3", removing === a.id && "opacity-60")}>
              <BrandTile brand={brandForApp(a.app_name)} className="size-9" />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 text-ui font-medium">
                  <span className="truncate">{a.app_name}</span>
                  {a.scopes.map((s) => (
                    <Badge key={s} variant="outline" className="h-4 px-1.5 text-3xs font-normal capitalize">{s}</Badge>
                  ))}
                </p>
                <p className="text-xs text-muted-foreground sm:truncate">
                  {a.redirect_host} · connected {relativeTime(a.created_at)} · {a.last_used_at ? `used ${relativeTime(a.last_used_at)}` : "not used yet"}
                </p>
              </div>
              {confirm === a.id ? (
                <div role="alert" className="flex shrink-0 items-center gap-1.5">
                  <span className="hidden text-xs text-muted-foreground sm:inline">Stops at once.</span>
                  <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
                  <Button size="sm" variant="destructive" onClick={() => { setConfirm(null); remove.mutate(a.id); }} aria-label={`Yes, remove ${a.app_name}`}>Remove</Button>
                </div>
              ) : (
                <Button size="sm" variant="ghost" className="text-muted-foreground" disabled={removing === a.id} onClick={() => setConfirm(a.id)} aria-label={`Remove ${a.app_name}`}>
                  {removing === a.id ? <ButtonSpinner /> : <Trash2 />} Remove
                </Button>
              )}
            </li>
          ))}
          {!apps.length ? <li className="py-4 text-ui text-muted-foreground">{empty ?? "No apps yet. Add Workloop in Claude or ChatGPT and sign in there; the app shows up here."}</li> : null}
        </ul>
      )}
    </>
  );
}

/* ----------------------------------------------------------------------------
 * AI apps as cards, with the setup in a side panel
 * ------------------------------------------------------------------------- */

/** The logo for one app with setup steps. */
export const brandOfApp = (app: AiAppId): Brand => AI_APPS.find((a) => a.id === app)!.brand;
/** A maker's logo: that of its first app. */
export const providerBrand = (p: AiProvider): Brand => brandOfApp(p.surfaces[0].app);

const KIND_ICON: Record<AiKind, LucideIcon> = { chat: MessagesSquare, coding: Terminal, editor: Code2, any: Plug };
const KIND_TINT: Record<AiKind, string> = { chat: ACCENT.blue, coding: ACCENT.violet, editor: ACCENT.teal, any: TONE.neutral };

/** A small coloured label for what kind of app it is: chat app, coding agent… */
export function AiKindChip({ kind }: { kind: AiKind }) {
  const Icon = KIND_ICON[kind];
  return (
    <span className="tint inline-flex h-5 shrink-0 items-center gap-1 rounded-md border px-1.5 text-2xs font-medium" style={{ "--tint": KIND_TINT[kind] } as React.CSSProperties}>
      <Icon className="size-3" aria-hidden />
      {AI_KIND_LABEL[kind]}
    </span>
  );
}

/** How many of your connections each app has, from the apps that signed in. */
export function useAiCounts() {
  const apps = useConnectedApps();
  const brands = (apps.data?.apps ?? []).map((a) => brandForApp(a.app_name));
  const count = (app: AiAppId) => (app === "other" ? 0 : brands.filter((b) => b === brandOfApp(app)).length);
  return { count, loading: apps.isLoading };
}

/**
 * A maker's ways to connect, as small tags on its card (a check on the ones you
 * connected). What each one is, and its steps, are in the side panel.
 */
export function AiSurfaceTags({ provider, count, loading }: { provider: AiProvider; count: (app: AiAppId) => number; loading?: boolean }) {
  return (
    <>
      {provider.surfaces.map((s) => (
        <Badge key={s.app} variant="outline" className="h-5 gap-1 px-1.5 text-2xs font-normal" data-testid={`ai-tag-${s.app}`}>
          {!loading && count(s.app) ? <Check className="size-3 text-success" aria-label="connected" /> : null}
          {s.name}
        </Badge>
      ))}
    </>
  );
}

/** One way to connect, inside a maker's side panel: your connections when you have some, otherwise its steps. */
function AiSurfaceBody({ surface, n, blocked }: { surface: AiSurface; n: number; blocked?: React.ReactNode }) {
  const brand = brandOfApp(surface.app);
  const KindIcon = KIND_ICON[surface.kind];
  const facts = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1.5"><KindIcon className="size-3.5" aria-hidden />{AI_KIND_LABEL[surface.kind]}</span>
      <span className="inline-flex items-center gap-1.5" title="Each person connects their own, and it works as them"><User className="size-3.5" aria-hidden />{AI_SCOPE_LABEL[surface.scope]}</span>
      <span>{surface.where}</span>
    </div>
  );
  const guide = <SetupGuide app={surface.app} only />;
  if (n) {
    return (
      <div className="min-w-0 space-y-4">
        {facts}
        <PanelSection title="Your connections">
          <p className="text-xs text-muted-foreground">These are yours and work in every project. Remove one and it stops at once.</p>
          <ConnectedAppsList brand={brand} />
        </PanelSection>
        <details className="rounded-xl border px-3 py-2">
          <summary className="cursor-pointer text-ui font-medium select-none">Connect {surface.name} on another device</summary>
          <div className="min-w-0">{guide}</div>
        </details>
      </div>
    );
  }
  return (
    <div className="min-w-0 space-y-4">
      {facts}
      <PanelSection title={surface.app === "other" ? "Connect another app to Workloop" : `Connect ${surface.name} to Workloop`}>
        {blocked ?? (
          surface.app === "other" ? null : (
            <p className="-mt-1.5 text-xs leading-relaxed text-muted-foreground">{surface.name} asks you to sign in with Workloop in your browser, and you choose what it may do. No token needed.</p>
          )
        )}
        <div className="min-w-0">{guide}</div>
      </PanelSection>
    </div>
  );
}

/**
 * The inside of a maker's side panel. A maker with one app shows it straight
 * away; Claude, with its chat apps and Claude Code, gets a tab for each,
 * opening on the one you connected (or the first).
 */
export function AiProviderBody({ provider, count, blocked }: { provider: AiProvider; count: (app: AiAppId) => number; blocked?: React.ReactNode }) {
  const first = provider.surfaces.find((s) => count(s.app))?.app ?? provider.surfaces[0].app;
  const [tab, setTab] = useState<string>(first);
  if (provider.surfaces.length === 1) {
    const s = provider.surfaces[0];
    return <AiSurfaceBody surface={s} n={count(s.app)} blocked={blocked} />;
  }
  return (
    <Tabs value={tab} onValueChange={setTab} className="min-w-0">
      <TabsList className="grid h-auto w-full gap-1 p-1" style={{ gridTemplateColumns: `repeat(${provider.surfaces.length}, minmax(0, 1fr))` }}>
        {provider.surfaces.map((s) => {
          const n = count(s.app);
          return (
            <TabsTrigger key={s.app} value={s.app} className="h-auto flex-col items-start gap-0.5 px-3 py-2 text-left" data-testid={`ai-surface-${s.app}`}>
              <span className="text-ui font-medium">{s.name}</span>
              <span className={cn("text-2xs", n ? "font-medium text-success" : "text-muted-foreground")}>{n ? "Connected" : AI_KIND_LABEL[s.kind]}</span>
            </TabsTrigger>
          );
        })}
      </TabsList>
      {provider.surfaces.map((s) => (
        <TabsContent key={s.app} value={s.app} className="mt-4 min-w-0">
          <AiSurfaceBody surface={s} n={count(s.app)} blocked={blocked} />
        </TabsContent>
      ))}
    </Tabs>
  );
}

/** A maker's status for its card: connected if you connected any of its apps. */
export function providerStatus(p: AiProvider, count: (app: AiAppId) => number): { n: number; status: CardStatus } {
  const n = p.surfaces.reduce((t, s) => t + count(s.app), 0);
  return { n, status: n ? { label: "Connected", tone: "on" } : { label: "Not connected", tone: "off" } };
}

/** The button on a maker's card: Manage once connected; Connect where there are steps to read; otherwise the one-press shortcut. */
export function providerShortcut(p: AiProvider, connected: boolean, open: () => void, go: (app: AiAppId) => Promise<void>) {
  const t = (k: string) => `${k}-${p.id}`;
  if (connected) return <Button size="sm" variant="outline" onClick={open} data-testid={t("manage")}>Manage</Button>;
  const s = p.surfaces[0];
  if (p.surfaces.length > 1 || s.app === "claude" || s.app === "chatgpt") {
    return <Button size="sm" variant="outline" onClick={open} data-testid={t("connect")}>Connect</Button>;
  }
  if (s.app === "other") return <Button size="sm" variant="outline" onClick={open}>Steps</Button>;
  return (
    <Button size="sm" variant="outline" onClick={() => { void go(s.app); if (s.app === "antigravity") open(); }}>
      {ONE_CLICK_LABEL[s.app]}
    </Button>
  );
}

/** Settings › AI connection: one card per AI maker with its apps inside; a click opens the setup in a side panel. */
export function AiAppCards({ off = false }: { off?: boolean }) {
  const { count, loading } = useAiCounts();
  const go = useOneClick();
  const [open, setOpen] = useState<string | null>(null);
  const providers = [...AI_PROVIDERS, OTHER_AI_PROVIDER];
  const statusOf = (p: AiProvider): CardStatus => {
    if (off) return { label: "Off in this workspace", tone: "muted" };
    if (p.id === "other") return { label: "Any MCP app", tone: "off" };
    const { n, status } = providerStatus(p, count);
    return n ? { label: "Connected by you", tone: "on" } : status;
  };
  const current = providers.find((p) => p.id === open);
  return (
    <div className="py-4">
      <div className="mb-4 space-y-1.5">
        <Label>Server address</Label>
        <CopyField value={serverUrl()} label="server address" />
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {providers.map((p) => {
          const st = statusOf(p);
          return (
            <AppCard
              key={p.id}
              brand={providerBrand(p)}
              name={p.name}
              status={st}
              text={p.text}
              testId={`ai-app-${p.id}`}
              loading={loading}
              onOpen={() => setOpen(p.id)}
              badges={<AiSurfaceTags provider={p} count={count} loading={loading} />}
              action={off ? null : providerShortcut(p, st.tone === "on", () => setOpen(p.id), go)}
            />
          );
        })}
      </ul>
      <AppPanel
        open={!!current}
        onClose={() => setOpen(null)}
        brand={current ? providerBrand(current) : undefined}
        name={current?.name ?? ""}
        status={current ? statusOf(current) : { label: "", tone: "off" }}
        text={current?.text ?? ""}
        testId="ai-app-panel"
      >
        {current ? (
          <AiProviderBody
            key={current.id}
            provider={current}
            count={count}
            blocked={off ? <p className="rounded-xl border border-dashed px-3 py-2 text-xs text-muted-foreground">The AI connection is off. Turn on <b>Allow the AI connection</b> above first; until then these steps won&apos;t work.</p> : undefined}
          />
        ) : null}
      </AppPanel>
    </div>
  );
}

/* ----------------------------------------------------------------------------
 * Profile: my tokens
 * ------------------------------------------------------------------------- */

const tk = ["profile", "tokens"] as const;

export function AiTokensSection() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: tk, queryFn: ({ signal }) => get<{ tokens: Token[]; access: Access }>("/profile/tokens", signal) });
  const [open, setOpen] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const revoke = useMutation({
    mutationFn: (id: string) => del(`/profile/tokens/${id}`),
    onMutate: (id) => setRevoking(id),
    onSuccess: () => { toast.success("Token revoked. Apps using it stop working now."); void qc.invalidateQueries({ queryKey: tk }); },
    onError: (e) => toast.error(errorText(e, "Couldn't revoke the token")),
    onSettled: () => setRevoking(null),
  });
  const access = q.data?.access;
  const active = (q.data?.tokens ?? []).filter((t) => !t.revoked_at && (!t.expires_at || Date.parse(t.expires_at) > now));

  return (
    <Section
      title="AI connection"
      badge={access ? <StatusPill tone={!access.allowed ? "red" : access.read_only ? "blue" : "green"}>{!access.allowed ? "Off for you" : access.read_only ? "Read-only" : "On"}</StatusPill> : null}
      description="Code editors such as Claude Code, Cursor and Antigravity connect with a token. Claude and ChatGPT sign in with Workloop instead (see Connected apps). Tokens are personal: don't share them."
      footer={
        access?.allowed ? (
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus /> New token
          </Button>
        ) : null
      }
    >
      {q.isPending ? (
        <Skeleton className="my-4 h-20 rounded-lg" />
      ) : !access?.allowed ? (
        <p className="py-4 text-ui text-muted-foreground">
          {access?.enabled ? "A workspace admin has turned the AI connection off for you." : "A workspace admin hasn't turned on the AI connection yet. Ask them to switch it on in Settings › AI connection."}
        </p>
      ) : (
        <>
          {secret ? (
            <div className="my-4 space-y-2 rounded-lg border border-foreground/15 bg-muted/40 p-3">
              <p className="text-ui font-medium">Copy your new token now. You won&apos;t see it again.</p>
              <CopyField value={secret} label="token" />
            </div>
          ) : null}
          <ul className="divide-y">
            {active.map((t) => (
              <li key={t.id} className={cn("flex items-center gap-3 py-3", revoking === t.id && "opacity-60")}>
                <KeyRound className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-ui font-medium">
                    {t.name}
                    {(t.scopes ?? ["read"]).map((s) => (
                      <Badge key={s} variant="outline" className="h-4 px-1.5 text-3xs font-normal capitalize">{s}</Badge>
                    ))}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    <code>{t.prefix}…</code> · made {relativeTime(t.created_at)} · {t.last_used_at ? `used ${relativeTime(t.last_used_at)}` : "never used"}
                    {t.expires_at ? ` · expires ${new Date(t.expires_at).toLocaleDateString()}` : ""}
                  </p>
                </div>
                <Button size="sm" variant="ghost" className="text-muted-foreground" disabled={revoking === t.id} onClick={() => revoke.mutate(t.id)} aria-label={`Revoke ${t.name}`}>
                  {revoking === t.id ? <ButtonSpinner /> : <Trash2 />} Revoke
                </Button>
              </li>
            ))}
            {!active.length ? <li className="py-4 text-ui text-muted-foreground">No tokens yet.</li> : null}
          </ul>
          <details className="group border-t" open={!!secret || !active.length}>
            <summary className="cursor-pointer py-3 text-ui font-medium select-none">How to connect an AI app</summary>
            <SetupGuide key={secret ? "with-token" : "no-token"} token={secret} app={secret ? "claude-code" : "claude"} />
          </details>
        </>
      )}
      <NewTokenDialog open={open} onOpenChange={setOpen} onMade={(s) => { setSecret(s); void qc.invalidateQueries({ queryKey: tk }); }} />
    </Section>
  );
}

function NewTokenDialog({ open, onOpenChange, onMade }: { open: boolean; onOpenChange: (o: boolean) => void; onMade: (secret: string) => void }) {
  const [name, setName] = useState("Claude");
  const [expiry, setExpiry] = useState("90");
  const [write, setWrite] = useState(true);
  const [remove, setRemove] = useState(false);
  const make = useMutation({
    mutationFn: () =>
      post<{ secret: string }>("/profile/tokens", {
        name,
        expires_in_days: expiry === "never" ? null : Number(expiry),
        scopes: ["read", ...(write ? ["write"] : []), ...(remove ? ["delete"] : [])],
      }),
    onSuccess: (r) => { toast.success("Token made. Copy it now."); onMade(r.secret); onOpenChange(false); },
    onError: (e) => toast.error(errorText(e, "Couldn't make the token")),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New access token</DialogTitle>
          <DialogDescription>Name it after the app that will use it, so you know which one to revoke later.</DialogDescription>
        </DialogHeader>
        <form id="token-form" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) make.mutate(); }}>
          <div className="space-y-1.5">
            <Label htmlFor="token-name">Name</Label>
            <Input id="token-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Claude Desktop on my laptop" autoFocus />
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-1.5 text-sm font-medium">What the AI may do</legend>
            <label className="flex items-start gap-2.5 text-ui">
              <Checkbox checked disabled className="mt-0.5" aria-label="Read" />
              <span><span className="font-medium">Read</span><span className="block text-xs text-muted-foreground">See projects, tickets, docs and people you can see.</span></span>
            </label>
            <label className="flex items-start gap-2.5 text-ui">
              <Checkbox checked={write} onCheckedChange={(v) => { setWrite(v === true); if (v !== true) setRemove(false); }} className="mt-0.5" aria-label="Write" />
              <span><span className="font-medium">Write</span><span className="block text-xs text-muted-foreground">Create and change tickets, docs, sprints, labels, comments and anything else you can change.</span></span>
            </label>
            <label className="flex items-start gap-2.5 text-ui">
              <Checkbox checked={remove} disabled={!write} onCheckedChange={(v) => setRemove(v === true)} className="mt-0.5" aria-label="Delete" />
              <span><span className="font-medium">Delete</span><span className="block text-xs text-muted-foreground">Move things to the trash and remove people, labels or fields you are allowed to remove.</span></span>
            </label>
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="token-expiry">Expires</Label>
            <Select value={expiry} onValueChange={setExpiry}>
              <SelectTrigger id="token-expiry"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="30">In 30 days</SelectItem>
                <SelectItem value="90">In 90 days</SelectItem>
                <SelectItem value="365">In a year</SelectItem>
                <SelectItem value="never">Never</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" form="token-form" disabled={!name.trim() || make.isPending}>{make.isPending ? <ButtonSpinner /> : <KeyRound />} Make token</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ----------------------------------------------------------------------------
 * Workspace settings: admin switches
 * ------------------------------------------------------------------------- */

type Rule = {
  id: string;
  allowed: boolean;
  team: { id: string; name: string } | null;
  person: { user_id: string; display_name: string; email: string; avatar_path: string | null } | null;
};
type AdminData = {
  settings: { mcp_enabled: boolean; mcp_read_only: boolean; version: number };
  rules: Rule[];
  tokens: { user_id: string; display_name: string; tokens: number; apps?: number; last_used_at: string | null; can_write?: boolean; can_delete?: boolean }[];
};
const ak = ["admin", "mcp"] as const;

export function AiConnectionAdmin() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ak, queryFn: ({ signal }) => get<AdminData>("/admin/mcp", signal) });
  const s = q.data?.settings;
  const [busy, setBusy] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (p: Partial<AdminData["settings"]>) => patch<{ settings: AdminData["settings"] }>("/admin/mcp", { version: s!.version, ...p }),
    onMutate: (p) => setBusy(Object.keys(p)[0] ?? null),
    onSuccess: (r, p) => {
      qc.setQueryData<AdminData>(ak, (old) => (old ? { ...old, settings: r.settings } : old));
      toast.success(p.mcp_enabled !== undefined ? (p.mcp_enabled ? "AI connection turned on" : "AI connection turned off") : p.mcp_read_only ? "AI connection is read-only now" : "AI connection can make changes now");
    },
    onError: (e) => { toast.error(errorText(e, "Couldn't save")); void qc.invalidateQueries({ queryKey: ak }); },
    onSettled: () => setBusy(null),
  });

  return (
    <SettingsPage title="AI connection" description="Let people connect AI apps such as Claude, ChatGPT, Cursor and Antigravity to Workloop through MCP. The AI works as the person who connected it, with their access.">
      {!s ? (
        <>
          <SectionCardSkeleton rows={2} />
          <AppCardGridSkeleton count={3} />
        </>
      ) : (
        <>
          <Section
            title="Access"
            description="Whether AI apps can reach this workspace at all, and what they may do."
            badge={<StatusPill tone={s.mcp_enabled ? (s.mcp_read_only ? "blue" : "green") : undefined}>{s.mcp_enabled ? (s.mcp_read_only ? "On, read-only" : "On") : "Off"}</StatusPill>}
          >
            <div className="divide-y">
              <SettingRow
                icon={<Plug />}
                tone={s.mcp_enabled ? "green" : undefined}
                htmlFor="ai-allow"
                title="Allow the AI connection"
                description={<>People can connect AI apps: Claude and ChatGPT sign in with Workloop, editors use a token from the person&apos;s profile. Turning this off stops every app and token at once.</>}
                control={<>
                  {busy === "mcp_enabled" ? <ButtonSpinner className="size-3.5" /> : null}
                  <Switch id="ai-allow" checked={s.mcp_enabled} disabled={!!busy} onCheckedChange={(v) => save.mutate({ mcp_enabled: v })} aria-label="Allow the AI connection" />
                </>}
              />
              <SettingRow
                icon={<Eye />}
                tone={s.mcp_enabled && s.mcp_read_only ? "blue" : undefined}
                htmlFor="ai-readonly"
                title="Read-only"
                description="AI apps can look things up but can't create, change or comment."
                control={<>
                  {busy === "mcp_read_only" ? <ButtonSpinner className="size-3.5" /> : null}
                  <Switch id="ai-readonly" checked={s.mcp_read_only} disabled={!!busy || !s.mcp_enabled} onCheckedChange={(v) => save.mutate({ mcp_read_only: v })} aria-label="Read-only" />
                </>}
              />
            </div>
          </Section>

          <RulesSection data={q.data!} />

          <Section title="Apps" description="Each person connects their own app and signs in with Workloop. Open an app for its steps to share with your team.">
            <AiAppCards off={!s.mcp_enabled} />
          </Section>

          <Section title="People with AI apps" description="Who has working tokens or connected apps. People remove their own in their profile; turning someone off above stops theirs at once.">
            <ul className="divide-y">
              {q.data!.tokens.map((t) => (
                <li key={t.user_id} className="flex items-center gap-3 py-3 text-ui">
                  <UserAvatar user={{ user_id: t.user_id, display_name: t.display_name }} size="sm" />
                  <span className="min-w-0 flex-1 truncate font-medium">{t.display_name}</span>
                  <span className="text-xs text-muted-foreground">
                    {[t.tokens ? `${t.tokens} token${t.tokens === 1 ? "" : "s"}` : null, t.apps ? `${t.apps} app${t.apps === 1 ? "" : "s"}` : null].filter(Boolean).join(", ")} · {t.can_delete ? "read, write, delete" : t.can_write ? "read, write" : "read only"} · {t.last_used_at ? `used ${relativeTime(t.last_used_at)}` : "never used"}
                  </span>
                </li>
              ))}
              {!q.data!.tokens.length ? <li className="py-4 text-ui text-muted-foreground">Nobody has connected an AI app yet.</li> : null}
            </ul>
          </Section>
        </>
      )}
    </SettingsPage>
  );
}

function RulesSection({ data }: { data: AdminData }) {
  const qc = useQueryClient();
  const teams = useTeams();
  const people = useAdminPeople();
  const [kind, setKind] = useState<"person" | "team">("person");
  const [target, setTarget] = useState("");
  const [allowed, setAllowed] = useState("false");
  const [removing, setRemoving] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: () => put("/admin/mcp", { [kind === "team" ? "team_id" : "user_id"]: target, allowed: allowed === "true" }),
    onSuccess: () => { toast.success("Exception saved"); setTarget(""); void qc.invalidateQueries({ queryKey: ak }); },
    onError: (e) => toast.error(errorText(e, "Couldn't save the exception")),
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`/admin/mcp?id=${id}`),
    onMutate: (id) => setRemoving(id),
    onSuccess: () => { toast.success("Exception removed"); void qc.invalidateQueries({ queryKey: ak }); },
    onError: (e) => toast.error(errorText(e, "Couldn't remove it")),
    onSettled: () => setRemoving(null),
  });
  const options = kind === "team" ? (teams.data ?? []).map((t) => ({ id: t.id, name: t.name })) : (people.data ?? []).filter((p) => !p.deactivated_at).map((p) => ({ id: p.user_id, name: p.display_name }));

  return (
    <Section title="Teams and people" description="Turn the connection off for a team, or on or off for one person. A person's own setting wins over their team's.">
      <div className="my-4 rounded-xl border bg-muted/30 p-3">
        <p className="mb-2 text-xs font-medium text-muted-foreground">Add an exception</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select value={kind} onValueChange={(v) => { setKind(v as "person" | "team"); setTarget(""); }}>
            <SelectTrigger className="bg-background sm:w-28" aria-label="Team or person"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="person">Person</SelectItem>
              <SelectItem value="team">Team</SelectItem>
            </SelectContent>
          </Select>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger className="min-w-0 flex-1 bg-background" aria-label={kind === "team" ? "Team" : "Person"}><SelectValue placeholder={kind === "team" ? "Pick a team" : "Pick a person"} /></SelectTrigger>
            <SelectContent>
              {options.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={allowed} onValueChange={setAllowed}>
            <SelectTrigger className="bg-background sm:w-28" aria-label="On or off"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="false">Off</SelectItem>
              {kind === "person" ? <SelectItem value="true">On</SelectItem> : null}
            </SelectContent>
          </Select>
          <Button disabled={!target || add.isPending} onClick={() => add.mutate()}>{add.isPending ? <ButtonSpinner /> : <Plus />} Add</Button>
        </div>
      </div>
      {data.rules.length ? (
        <ul className="divide-y border-t">
          {data.rules.map((r) => (
            <li key={r.id} className={cn("flex items-center gap-3 py-3 text-ui", removing === r.id && "opacity-60")}>
              {r.person ? (
                <UserAvatar user={r.person} size="md" />
              ) : (
                <span className="tint flex size-8 shrink-0 items-center justify-center rounded-lg border" style={{ "--tint": "var(--tone-blue)" } as React.CSSProperties}><UsersRound className="size-4" /></span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{r.person?.display_name ?? r.team?.name}</span>
                <span className="block text-xs text-muted-foreground">{r.team ? "Team" : "Person"}</span>
              </span>
              <StatusPill tone={r.allowed ? "green" : "red"}>{r.allowed ? "On" : "Off"}</StatusPill>
              <Button size="icon-xs" variant="ghost" className="text-muted-foreground" disabled={removing === r.id} onClick={() => remove.mutate(r.id)} aria-label="Remove exception">
                {removing === r.id ? <ButtonSpinner /> : <X />}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex items-center gap-3 border-t py-4 text-ui text-muted-foreground">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted"><UsersRound className="size-4" /></span>
          No exceptions: everyone can connect while the switch is on.
        </div>
      )}
    </Section>
  );
}


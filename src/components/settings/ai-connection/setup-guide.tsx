"use client";

import { toast } from "sonner";
import { Copy, ExternalLink, Info, Plus, ShieldCheck, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { CODEX_LOGIN, CONNECTOR_PAGES, claudeCodeCommand, codexCommand, installLink, type AiSetupId } from "@/lib/shared/ai-apps";
import { BrandLogo, type Brand } from "@/components/integrations/brand-logo";
import { CodeBlock, CopyField, TOKEN_PLACEHOLDER, serverUrl } from "./shared";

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
export const _sameApps: [AiAppId, AiSetupId] extends [AiSetupId, AiAppId] ? true : never = true;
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
export const ADDRESS_IN_STEPS = new Set<AiAppId>(["claude", "chatgpt", "claude-code", "codex", "cursor", "vscode"]);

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

export function Steps({ items }: { items: React.ReactNode[] }) {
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
export function Note({ warn = false, children }: { warn?: boolean; children: React.ReactNode }) {
  const Icon = warn ? TriangleAlert : Info;
  return (
    <div className={cn("flex gap-2.5 rounded-lg px-3 py-2.5 text-xs leading-relaxed", warn ? "border border-warning/30 bg-warning/5 text-foreground" : "bg-muted/60 text-muted-foreground")}>
      <Icon className={cn("mt-px size-3.5 shrink-0", warn ? "text-warning" : "text-muted-foreground")} aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export const B = ({ children }: { children: React.ReactNode }) => <span className="font-medium text-foreground">{children}</span>;

export function OneClick({ app }: { app: AiAppId }) {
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
export function TokenFallback({ token, children }: { token?: string | null; children: React.ReactNode }) {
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


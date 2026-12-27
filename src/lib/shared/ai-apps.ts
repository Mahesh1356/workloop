/**
 * Install links and commands for adding Workloop to AI apps, as each app
 * documents them. All carry only the server address: the app then asks the
 * person to sign in with Workloop, so no token is in any link.
 */

/** Where each web app adds a connector (checked against their own help pages). */
export const CONNECTOR_PAGES = {
  claude: "https://claude.ai/customize/connectors",
  chatgpt: "https://chatgpt.com/plugins",
} as const;

/**
 * Grok Build (formerly Cursor): cursor://anysphere.cursor-deeplink/mcp/install?name=…&config=base64(JSON of the server, without its name).
 * VS Code: vscode:mcp/install?{URL-encoded JSON with the name}.
 */
export function installLink(app: "cursor" | "vscode", url: string): string {
  if (app === "cursor") {
    const config = btoa(JSON.stringify({ url }));
    return `cursor://anysphere.cursor-deeplink/mcp/install?name=workloop&config=${encodeURIComponent(config)}`;
  }
  return `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: "workloop", type: "http", url }))}`;
}

/** The commands that add Workloop to Codex, then sign in to it. */
export const codexCommand = (url: string) => `codex mcp add workloop --url ${url}`;
export const CODEX_LOGIN = "codex mcp login workloop";

/** The one command that adds Workloop to Claude Code for all your projects. */
export const claudeCodeCommand = (url: string) => `claude mcp add --transport http --scope user workloop ${url}`;

/* ----------------------------------------------------------------------------
 * AI apps grouped by who makes them. One card per maker (Claude, ChatGPT…),
 * with each way to use it inside: Claude's chat apps and Claude Code are both
 * Claude. New kinds of connection, such as agents, go in as another kind.
 * ------------------------------------------------------------------------- */

/** Every app with its own setup steps. */
export type AiSetupId = "claude" | "chatgpt" | "claude-code" | "codex" | "cursor" | "vscode" | "antigravity" | "other";

/** What kind of app a way to connect is. */
export type AiKind = "chat" | "coding" | "editor" | "any";

export const AI_KIND_LABEL: Record<AiKind, string> = {
  chat: "Chat app",
  coding: "Coding agent",
  editor: "Editor agent",
  any: "Any MCP app",
};

/**
 * Whose connection it is. Every AI app today is personal: each person connects
 * their own and it works as them. Workspace agents (set up once by an admin,
 * working for the whole team) come later as "workspace".
 */
export type AiScope = "personal" | "workspace";

export const AI_SCOPE_LABEL: Record<AiScope, string> = {
  personal: "Personal",
  workspace: "Workspace",
};

/** One way to use a maker's AI with Workloop, e.g. Claude Code. */
export type AiSurface = { app: AiSetupId; name: string; where: string; kind: AiKind; scope: AiScope };

export type AiProvider = { id: string; name: string; text: string; surfaces: AiSurface[] };

/** The AI makers shown as cards, in order. */
export const AI_PROVIDERS: AiProvider[] = [
  {
    id: "claude",
    name: "Claude",
    text: "Ask Claude to find, create and update tickets and docs, in its chat apps or from Claude Code while you code.",
    surfaces: [
      { app: "claude", name: "Claude app", where: "Web, desktop and phone", kind: "chat", scope: "personal" },
      { app: "claude-code", name: "Claude Code", where: "Terminal and editors", kind: "coding", scope: "personal" },
    ],
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    text: "Look up and change tickets and docs from ChatGPT, or from Codex while you code.",
    surfaces: [
      { app: "chatgpt", name: "ChatGPT", where: "Web", kind: "chat", scope: "personal" },
      { app: "codex", name: "Codex", where: "Terminal and editors", kind: "coding", scope: "personal" },
    ],
  },
  {
    id: "cursor",
    name: "Grok Build (Cursor)",
    text: "Read and update tickets from the agent in Grok Build, formerly Cursor.",
    surfaces: [{ app: "cursor", name: "Grok Build", where: "Its agent", kind: "editor", scope: "personal" }],
  },
  {
    id: "vscode",
    name: "VS Code",
    text: "Use Workloop from agent mode in VS Code.",
    surfaces: [{ app: "vscode", name: "VS Code", where: "Agent mode", kind: "editor", scope: "personal" }],
  },
  {
    id: "antigravity",
    name: "Antigravity",
    text: "Let Antigravity's agents read and update tickets and docs.",
    surfaces: [{ app: "antigravity", name: "Antigravity", where: "Its agents", kind: "coding", scope: "personal" }],
  },
];

/** The last card in Settings › AI connection: steps for any other MCP app. */
export const OTHER_AI_PROVIDER: AiProvider = {
  id: "other",
  name: "Other apps",
  text: "Any app that supports remote MCP servers.",
  surfaces: [{ app: "other", name: "Any MCP app", where: "Sign-in or a token", kind: "any", scope: "personal" }],
};

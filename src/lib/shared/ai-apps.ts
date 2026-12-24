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

/** The one command that adds Workloop to Claude Code for all your projects. */
export const claudeCodeCommand = (url: string) => `claude mcp add --transport http --scope user workloop ${url}`;

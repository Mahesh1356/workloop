# AI connection (MCP)

Workloop is a [Model Context Protocol](https://modelcontextprotocol.io) server, so AI apps such as Claude, ChatGPT, Claude Code, Grok Build (formerly Cursor), VS Code and Antigravity can read and update your tickets and docs. The AI works **as the person who connected it**: it sees and changes only what that person can, every change shows in history under their name, and the same rate limits apply.

Every app listed here **signs in with Workloop in the browser**: add Workloop's address in the app; it opens Workloop's sign-in (or uses the browser session you're already signed in to), you pick what the app may do and press **Allow**. No token to copy. A **personal access token** stays available as a fallback for editors and for apps that don't support the sign-in.

| App | Fastest way in | Then |
| --- | --- | --- |
| Claude (web, desktop, phone) | **Connect** opens the steps in Workloop, with **Open Claude** (copies the address, opens Claude's connectors page) | **Add › Add custom connector**, paste, **Add**, **Connect**, Allow |
| ChatGPT | **Connect** opens the steps in Workloop, with **Open ChatGPT** (copies the address, opens ChatGPT's Plugins) | **+ › Add custom MCP server**, paste, OAuth, **Create as a plugin**, Allow |
| Claude Code | **Copy command**: `claude mcp add --transport http --scope user workloop https://YOUR-SITE/api/mcp` | `/mcp` › workloop › Authenticate, Allow |
| Grok Build (formerly Cursor) | **Add to Grok Build** install link (one click) | Sign in, Allow |
| VS Code | **Add to VS Code** install link (one click) | Sign in, Allow |
| Antigravity | **Copy address** (Antigravity has no install link for custom servers yet) | + › Custom › paste › Add › Authenticate, Allow, paste the code back |

The buttons are in Settings › AI connection, on your Profile and on every project's **Integrations** tab.

**Needs:** `SUPABASE_JWT_SECRET` set on the server (Supabase → Project Settings → JWT Keys → Legacy JWT Secret).

## 1. Turn it on (an admin)

Settings → **AI connection** → switch on **Allow the AI connection**. There you can also:

- make it **read-only** (AI apps can look things up but not create, change or comment),
- turn it off for a **team**, or on or off for one **person** (a person's own setting wins over their team's),
- see who has tokens or connected apps. Turning the main switch off stops every token and app at once.

## 2. Connect Claude or ChatGPT (sign in with Workloop)

The server address is `https://YOUR-SITE/api/mcp`. Claude and ChatGPT reach it from the internet, so it must be your deployed site, not `localhost`.

**Claude** (web, Claude Desktop and the phone app share one list). On the Integrations tab, **Connect** shows these steps in Workloop first:

1. Copy your Workloop address, then press **Open Claude** (it opens Claude's connectors page, claude.ai/customize/connectors, in a new tab).
2. In Claude, press **Add** at the top right and choose **Add custom connector**. Paste the address and press **Continue**.
3. Keep the name **Workloop**, check that sign-in is set to **OAuth**, and press **Add**.
4. Find **Workloop** in your list and press **Connect**. Workloop opens: sign in, choose what Claude may do and press **Allow**.

On a Claude Team or Enterprise plan, an Owner adds it once in **Organization settings › Connectors › Add › Custom › Web**; then each person presses **Connect**. Free plans can add one custom connector.

**ChatGPT** (web). **Connect** on the Integrations tab shows these steps first:

1. Copy your Workloop address, then press **Open ChatGPT** (it opens **Plugins**, chatgpt.com/plugins, in a new tab).
2. Press **+** and choose **Add custom MCP server**. Name it **Workloop** and paste the address under **Connection**.
3. Choose **OAuth** for sign-in, tick **I understand and want to continue**, and press **Create as a plugin**.
4. When ChatGPT asks you to sign in, Workloop opens: sign in, choose and press **Allow**.

On ChatGPT Business, Enterprise and Edu, an admin or owner adds it (or someone they allow). On other plans ChatGPT may let the app only read. ChatGPT asks before each change it makes.

**What people see:** the consent screen shows the app's name, the site it returns to, the workspace, and three choices: **Read** (always on), **Write** and **Delete** (Delete starts unticked). Connected apps are listed in **Settings › Profile › Connected apps** with **Remove**, which stops the app at once. **Sign out everywhere**, changing the password and turning the account off also disconnect every app. Admin switches (off, read-only, team and person exceptions) apply exactly as for tokens.

## 3. Or use a token (each person)

Settings → **Profile** → **AI connection** → **New token**. Name it after the app, pick what it may do and when it expires, and copy it right away: Workloop shows it only once and stores only a hash. Revoke it there at any time. Up to 10 tokens per person.

| Permission | Lets the AI |
| --- | --- |
| **Read** (always on) | See projects, tickets, docs and people the person can see |
| **Write** | Create and change things: tickets, docs, sprints, milestones, labels, statuses, members, invites and more |
| **Delete** | Move things to the trash and remove members, labels, fields and the like |

On top of the token's permissions, the person's own role and access apply to every call, and an admin's **read-only** switch blocks all changes.

## 4. Add Workloop to your editor with a token

Send the token as `Authorization: Bearer wl_pat_…`. The same steps, with your address filled in and copy buttons, are in Settings → AI connection, on your Profile and on every project's **Integrations** tab.

**Claude Code**

```bash
claude mcp add --transport http workloop https://YOUR-SITE/api/mcp \
  --header "Authorization: Bearer YOUR_WORKLOOP_TOKEN"
```

**Claude Desktop** (Settings → Developer → Edit Config, then restart Claude; needs Node.js)

```json
{
  "mcpServers": {
    "workloop": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://YOUR-SITE/api/mcp", "--header", "Authorization: Bearer ${WORKLOOP_TOKEN}"],
      "env": { "WORKLOOP_TOKEN": "YOUR_WORKLOOP_TOKEN" }
    }
  }
}
```

**Grok Build, formerly Cursor** (`~/.cursor/mcp.json`)

```json
{ "mcpServers": { "workloop": { "url": "https://YOUR-SITE/api/mcp", "headers": { "Authorization": "Bearer YOUR_WORKLOOP_TOKEN" } } } }
```

**VS Code** (`.vscode/mcp.json`)

```json
{ "servers": { "workloop": { "type": "http", "url": "https://YOUR-SITE/api/mcp", "headers": { "Authorization": "Bearer YOUR_WORKLOOP_TOKEN" } } } }
```

**Antigravity** (agent panel **… › MCP Servers › Manage MCP Servers › View raw config**, or in the Antigravity app **Plugins › Installed › MCP Servers**; the file is `~/.gemini/config/mcp_config.json`, or `.agents/mcp_config.json` in a project)

```json
{ "mcpServers": { "workloop": { "serverUrl": "https://YOUR-SITE/api/mcp", "headers": { "Authorization": "Bearer YOUR_WORKLOOP_TOKEN" } } } }
```

Or from a terminal: `agy mcp add --type http -H "Authorization: Bearer YOUR_WORKLOOP_TOKEN" workloop https://YOUR-SITE/api/mcp`.

Leave out the `headers` (or `--header`) part and these apps sign in with Workloop in the browser instead.

**Check it from a terminal**

```bash
curl -s https://YOUR-SITE/api/mcp \
  -H "Authorization: Bearer YOUR_WORKLOOP_TOKEN" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"whoami","arguments":{}}}'
```

## What the AI can do

| Tool | What it does |
| --- | --- |
| `whoami` | Who the token acts as, and whether the connection is read-only |
| `search` | Find tickets, docs and projects by words or key |
| `query` | Find tickets across projects with WQL (like Jira's JQL), or docs and forms with `kind = doc` / `kind = form`. See [WQL](wql.md) |
| `list_projects`, `list_tickets`, `get_ticket`, `my_work`, `list_sprints` | Read projects, tickets (with comments, sub-tasks, links, linked docs), your open work and sprints. Image attachments come with a private link that works for one hour |
| `list_doc_spaces`, `list_docs`, `get_doc` | Read docs as Markdown-like text |
| `create_ticket`, `update_ticket`, `add_comment` | Create and change tickets and comment (Write) |
| `create_doc`, `update_doc` | Create pages and replace a page's text; people editing live see it merge in (Write) |
| `delete_ticket`, `delete_doc` | Move a ticket or page to the trash (Delete) |
| `api_reference`, `api_request` | Every other action in the app: projects, sprints, milestones, labels, statuses, types, custom fields, members, invites, teams, docs spaces, media, settings, notifications and dashboards. `api_reference` lists them with their inputs; `api_request` runs one as the person |

Sign-in, passwords, access tokens, connected apps, the AI connection's own settings, standalone upload endpoints and transferring ownership are unavailable through `api_request`. If your AI app says a tool is missing, reconnect Workloop in the app so it reloads the tool list.

`create_doc` and `create_ticket` accept an optional `images` array when the AI client can supply file bytes. Each entry takes `file_name`, `mime_type`, `base64` (the image bytes as standard base64) and optional `alt_text`. Each call can send up to four PNG, JPEG, WebP or GIF files totalling 2 MB. Workloop attaches successful uploads and places them inline after the text. If an upload fails after creation, the result includes the created doc or ticket and the error for that image.

## How the sign-in works (for developers)

Workloop is its own OAuth 2.1 authorization server for `/api/mcp`, following the [MCP authorization spec](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization):

| | |
| --- | --- |
| 401 challenge | `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource/api/mcp", scope="read write delete"` |
| Protected resource metadata | `/.well-known/oauth-protected-resource/api/mcp` (and `/.well-known/oauth-protected-resource`) |
| Authorization server metadata | `/.well-known/oauth-authorization-server` (issuer = your site's address) |
| Client registration | Client ID metadata documents (an https `client_id`, fetched with private addresses blocked) and dynamic client registration at `/api/oauth/register` |
| Authorization | `/oauth/authorize`: sign-in, then the consent screen. PKCE with `S256` is required; `iss` is added to every redirect (RFC 9207) |
| Tokens | `/api/oauth/token`: access tokens last 1 hour, refresh tokens 60 days and change on every use. Revocation at `/api/oauth/revoke` |
| Scopes | `read`, `write`, `delete` (plus `offline_access`, which is always granted) |
| Audience | Tokens work only for this site's `/api/mcp` (`resource`, RFC 8707) and nowhere else in the API |

**Logo:** to apps on MCP `2025-11-25`, `serverInfo` includes `title`, `websiteUrl` and `icons`: `/icon.svg`, `/icon-192.png` and `/icon-512.png` on your site's own address (plain https links, not inline data). Whether an app shows it is up to the app. VS Code shows server icons. Claude and Claude Code don't use `serverInfo.icons` yet: Claude shows the favicon of your site's main domain, looked up through Google, so a site on a shared address such as `*.vercel.app` gets that host's icon; a custom domain with Workloop's favicon shows Workloop's logo.

Return addresses must be https, http on `localhost`/`127.0.0.1` (any port, for Claude Code), or an app's own scheme such as `cursor://` (RFC 8252); `javascript:`, `data:`, `file:` and similar are refused. Only hashes of codes and tokens are stored. Codes and expired tokens are cleared by the daily clean-up.

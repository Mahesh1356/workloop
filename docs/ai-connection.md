# AI connection (MCP)

Workloop is a [Model Context Protocol](https://modelcontextprotocol.io) server, so AI apps such as Claude can read and update your tickets and docs. The AI works **as the person who made the token**: it sees and changes only what that person can, every change shows in history under their name, and the same rate limits apply.

**Needs:** `SUPABASE_JWT_SECRET` set on the server (Supabase → Project Settings → JWT Keys → Legacy JWT Secret).

## 1. Turn it on (an admin)

Settings → **AI connection** → switch on **Allow the AI connection**. There you can also:

- make it **read-only** (AI apps can look things up but not create, change or comment),
- turn it off for a **team**, or on or off for one **person** (a person's own setting wins over their team's),
- see who has tokens. Turning the main switch off stops every token at once.

## 2. Make a token (each person)

Settings → **Profile** → **AI connection** → **New token**. Name it after the app, pick what it may do and when it expires, and copy it right away: Workloop shows it only once and stores only a hash. Revoke it there at any time. Up to 10 tokens per person.

| Permission | Lets the AI |
| --- | --- |
| **Read** (always on) | See projects, tickets, docs and people the person can see |
| **Write** | Create and change things: tickets, docs, sprints, milestones, labels, statuses, members, invites and more |
| **Delete** | Move things to the trash and remove members, labels, fields and the like |

On top of the token's permissions, the person's own role and access apply to every call, and an admin's **read-only** switch blocks all changes.

## 3. Add Workloop to your AI app

The server address is `https://YOUR-SITE/api/mcp` (Streamable HTTP). Send the token as `Authorization: Bearer wl_pat_…`. The same steps, with your address filled in and copy buttons, are in Settings → AI connection and on your Profile.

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

**Cursor** (`~/.cursor/mcp.json`)

```json
{ "mcpServers": { "workloop": { "url": "https://YOUR-SITE/api/mcp", "headers": { "Authorization": "Bearer YOUR_WORKLOOP_TOKEN" } } } }
```

**VS Code** (`.vscode/mcp.json`)

```json
{ "servers": { "workloop": { "type": "http", "url": "https://YOUR-SITE/api/mcp", "headers": { "Authorization": "Bearer YOUR_WORKLOOP_TOKEN" } } } }
```

Claude on the web and phone, and ChatGPT, add remote servers only through an OAuth sign-in, which Workloop doesn't offer yet.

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
| `list_projects`, `list_tickets`, `get_ticket`, `my_work`, `list_sprints` | Read projects, tickets (with comments, sub-tasks, links, linked docs), your open work and sprints. Image attachments come with a private link that works for one hour |
| `list_doc_spaces`, `list_docs`, `get_doc` | Read docs as Markdown-like text |
| `create_ticket`, `update_ticket`, `add_comment` | Create and change tickets and comment (Write) |
| `create_doc`, `update_doc` | Create pages and replace a page's text; people editing live see it merge in (Write) |
| `delete_ticket`, `delete_doc` | Move a ticket or page to the trash (Delete) |
| `api_reference`, `api_request` | Every other action in the app: projects, sprints, milestones, labels, statuses, types, custom fields, members, invites, teams, docs spaces, media, settings, notifications and dashboards. `api_reference` lists them with their inputs; `api_request` runs one as the person |

Sign-in, passwords, access tokens, the AI connection's own settings, uploads and transferring ownership are never reachable through it. If your AI app says a tool is missing, reconnect Workloop in the app so it reloads the tool list.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/logo-dark.svg">
    <img src="public/brand/logo-light.svg" alt="Workloop logo" width="96" height="96">
  </picture>
</p>

# Workloop

**Open source work tracking for small teams.** Boards, backlogs, sprints, milestones and live docs, deployed to your own Vercel and Supabase in about ten minutes. No per-seat price, and your data stays in your own database.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FMahesh1356%2Fworkloop&env=WORKLOOP_SECRET&envDescription=32%20random%20bytes.%20Generate%20one%20on%20the%20Workloop%20site%20or%20with%3A%20openssl%20rand%20-base64%2032.%20Save%20it%20somewhere%20safe.&envLink=https%3A%2F%2Fgithub.com%2FMahesh1356%2Fworkloop%2Fblob%2Fmain%2Fdocs%2Fdeploy.md%23workloop_secret&project-name=workloop&repository-name=workloop&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22supabase%22%2C%22productSlug%22%3A%22supabase%22%7D%5D)

> Before you press the button, make a `WORKLOOP_SECRET` (32 random bytes) and save it somewhere safe:
> `openssl rand -base64 32`, or use the generator on the Workloop website. Vercel asks for it during the deploy.

<!-- Screenshots: replace with real captures before the first release -->
| Board | Ticket | Docs |
| --- | --- | --- |
| ![Board](docs/images/board.png) | ![Ticket](docs/images/ticket.png) | ![Docs](docs/images/docs.png) |

## What you get

- **Projects** with Scrum (sprints, story points, burndown, velocity) or Kanban (work-in-progress limits)
- **Tickets** with types, custom statuses, priorities, labels, custom fields, subtasks, links ("blocks", "duplicates") and comments with @mentions
- **Board, list and backlog** views, saved filters, keyboard shortcuts and a command menu
- **Milestones and releases** with progress that updates as tickets close
- **Docs spaces** with live co-editing, version history and public links
- **People and access:** Owner, Admin, Member and Guest roles, teams, private projects, invite links
- **Security:** two-step sign-in (and an option to require it), rate limits, an append-only activity log, and every permission checked by the API *and* by the database (row level security)
- **GitHub and Bitbucket:** commits, branches and pull requests that mention a ticket key show on the ticket, and merged pull requests can move tickets to Done
- **AI connection (MCP):** let Claude and other AI apps read and update tickets and docs as you, with personal tokens an admin can switch off or make read-only
- **Works offline (read-only)** and installs like an app
- **Updates on your terms:** a banner tells admins about new releases; one click runs the update in your own GitHub repo

## Contents

- [Quick start: every command](#quick-start-every-command)
- [Deploy (one click on Vercel)](#deploy-one-click-on-vercel)
- [Manual setup (your own Supabase project)](#manual-setup-your-own-supabase-project)
- [Local setup (run it on your computer)](#local-setup-run-it-on-your-computer)
- [Where to find each value in Supabase](#where-to-find-each-value-in-supabase)
- [Roles and permissions](#roles-and-permissions)
- [GitHub and Bitbucket](#github-and-bitbucket)
- [AI connection (MCP)](#ai-connection-mcp)
- [Troubleshooting](#troubleshooting)
- [Updating](#updating)

## Quick start: every command

Copy and run these in order. Each block says where it fits; details follow in the sections below.

**1. Get the code**

```bash
git clone https://github.com/Mahesh1356/workloop.git
cd workloop
npm install                    # a few "npm warn ERESOLVE" lines are normal
cp .env.example .env.local
```

**2. Make your secrets**

```bash
# WORKLOOP_SECRET (required). Paste the output into .env.local and keep a copy somewhere safe.
openssl rand -base64 32
# no openssl? use Node instead:
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"

# Browser push keys (optional). Paste into NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY.
npx web-push generate-vapid-keys

# URL-encode your database password if it has special characters (@ # / : ? % &).
node -e "console.log(encodeURIComponent(process.argv[1]))" 'your-p@ss#word'
```

**3. Fill in `.env.local`** with your Supabase values (see [Where to find each value](#where-to-find-each-value-in-supabase)):

```bash
NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
WORKLOOP_SECRET=the-value-from-step-2
POSTGRES_URL_NON_POOLING=postgresql://postgres.YOUR-PROJECT:URL-ENCODED-PASSWORD@aws-0-REGION.pooler.supabase.com:5432/postgres
# optional
SUPABASE_JWT_SECRET=legacy-jwt-secret
APP_URL=http://localhost:3000
```

**4. Create the database tables** (safe to run again; it skips what's done)

```bash
npm run db:migrate
```

**5. Run it**

```bash
# development
npm run dev                    # open http://localhost:3000 → Setup screen

# or production on your own machine/server
npm run build
npm start                      # http://localhost:3000
```

**6. Deploy to Vercel** (instead of running it yourself)

```bash
# Option 1: press "Deploy with Vercel" at the top of this page (creates Supabase for you).
# Option 2: Vercel CLI with your own Supabase project:
npm i -g vercel
vercel link                                    # create or pick a Vercel project
vercel env add NEXT_PUBLIC_SUPABASE_URL production
vercel env add SUPABASE_PUBLISHABLE_KEY production
vercel env add SUPABASE_SECRET_KEY production
vercel env add WORKLOOP_SECRET production
vercel env add POSTGRES_URL_NON_POOLING production
vercel env add SUPABASE_JWT_SECRET production  # optional
vercel env add CRON_SECRET production          # optional: daily trash clean-up (openssl rand -hex 32)
vercel --prod                                  # builds: db:migrate, then next build
```

**7. Check it works**

```bash
curl http://localhost:3000/api/health          # {"ok":true,...}
npm run typecheck && npm run lint && npm run test:unit
```

## Deploy (one click on Vercel)

The easiest way. Vercel creates the Supabase project for you and fills in its keys.

1. Make your `WORKLOOP_SECRET` and save it somewhere safe:
   ```bash
   openssl rand -base64 32
   ```
2. Press **Deploy with Vercel** at the top of this page. Vercel copies this repo into your GitHub account and asks you to add **Supabase**. That creates the database and sets `NEXT_PUBLIC_SUPABASE_URL`, the keys, `SUPABASE_JWT_SECRET` and `POSTGRES_URL_NON_POOLING` for you.
3. Paste your secret when Vercel asks for `WORKLOOP_SECRET`, then deploy. The build runs the database migrations first (`vercel-build` = `db:migrate` + `next build`). If a migration fails, the build fails and nothing changes.
4. Open your new site. The **Setup** screen checks the settings and the database, then asks for the secret to create the Owner account.
5. Onboarding asks for your company name, creates your first project and gives you invite links for your team.

More detail and screenshots: [docs/deploy.md](docs/deploy.md).

### Free plan notes (please read)

- **Supabase Free pauses a project after 1 week without use.** The first visit after a pause is slow, and a paused project can't be reached until it resumes.
- **500 MB database and 1 GB file storage** on Supabase Free. Workloop shows your usage in Settings → Media library and marks features that use extra space.
- **No automatic backups** on Supabase Free. For company use, Supabase Pro (about $25 a month) adds daily backups and no pausing.
- We could not confirm whether Vercel's Hobby plan allows company use; check Vercel's current terms.

### Trash is emptied after 30 days

Tickets, docs, milestones, projects and docs spaces in the trash are deleted for good 30 days after they were trashed, together with their uploaded files.

- **On Vercel:** `vercel.json` has one daily Cron job (the Hobby plan allows one) that calls `/api/v1/cron/purge-trash`. Add a `CRON_SECRET` environment variable and Vercel sends it with every call; without it the route refuses all calls.
- **Anywhere else, or without `CRON_SECRET`:** when an admin opens the Projects page or a docs space, Workloop empties old trash in the background, at most once every 12 hours.
- **Run it yourself:** `curl -H "Authorization: Bearer $CRON_SECRET" https://YOUR-SITE/api/v1/cron/purge-trash`

## Manual setup (your own Supabase project)

Use this when you already have a Supabase project, or you host Workloop somewhere other than the Deploy button. You need Node.js 22 or newer.

**1. Create a Supabase project** at [supabase.com](https://supabase.com/dashboard). Write down the database password you choose; you need it in step 3.

**2. Get the code and install packages**

```bash
git clone https://github.com/Mahesh1356/workloop.git
cd workloop
npm install
```

`npm install` prints a few `npm warn ERESOLVE overriding peer dependency` lines (ESLint 10 vs the Next.js lint plugins). They are harmless: the install still succeeds.

**3. Create `.env.local`**

```bash
cp .env.example .env.local
```

Fill it in. See [Where to find each value](#where-to-find-each-value-in-supabase) for the dashboard locations.

| Variable | Required? | What it is |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | **Required** | Project URL, like `https://abcd1234.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | **Required** | Publishable key (`sb_publishable_...`). The legacy `anon` key also works, as `NEXT_PUBLIC_SUPABASE_ANON_KEY`. |
| `SUPABASE_SECRET_KEY` | **Required** | Secret key (`sb_secret_...`). The legacy `service_role` key also works, as `SUPABASE_SERVICE_ROLE_KEY`. Server only, never sent to the browser. |
| `WORKLOOP_SECRET` | **Required** | Your own random secret, at least 32 characters. Make it with `openssl rand -base64 32`. The Setup screen asks for it. |
| `POSTGRES_URL_NON_POOLING` | **Required for migrations** | Postgres connection string, used only by `npm run db:migrate`. `DATABASE_URL` works too. |
| `SUPABASE_JWT_SECRET` | Optional | The **Legacy JWT Secret**. Needed only for live co-editing of docs and the instant notification bell. Without it, docs still save normally and the bell refreshes every 30 seconds. |
| `APP_URL` | Optional | Your site's public address, used in invite links (for example `https://work.example.com`). |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Optional | Browser push notifications. Make a pair with `npx web-push generate-vapid-keys`. |
| `CRON_SECRET` | Optional | Lets the daily Vercel Cron job empty the trash (see "Trash" below). Make one with `openssl rand -hex 32`. |
| `WORKLOOP_DEPLOY_REPO` | Optional | Your copy of the repo on GitHub (`owner/repo`), so the Update button opens its Actions page. |

The JWKS URL that Supabase shows next to the JWT keys is **not** used by Workloop. Leave it out.

**The database connection string (`POSTGRES_URL_NON_POOLING`)**

- **User name:** `postgres`. In the Session pooler string it is written `postgres.YOUR-PROJECT-REF` (the user name plus your project ref, like `postgres.abcd1234`). The Direct connection string uses plain `postgres`.
- **Password:** the database password you set when you created the Supabase project. Supabase never shows it again. If you don't have it, reset it under **Project Settings → Database → Reset database password**, then use the new one.
- **Format** (replace the CAPITAL parts; copy the host and region from the **Connect** button):

```
# Session pooler (recommended, works on IPv4)
POSTGRES_URL_NON_POOLING=postgresql://postgres.YOUR-PROJECT-REF:YOUR-URL-ENCODED-PASSWORD@aws-0-YOUR-REGION.pooler.supabase.com:5432/postgres

# Direct connection (needs IPv6)
POSTGRES_URL_NON_POOLING=postgresql://postgres:YOUR-URL-ENCODED-PASSWORD@db.YOUR-PROJECT-REF.supabase.co:5432/postgres
```

Tip: the easiest fix for password trouble is to reset it to a long password made only of letters and numbers. Then nothing needs encoding.

**If your database password has symbols, URL-encode them** in the connection string, or the connection fails with an "invalid URL" or "password authentication failed" error:

| Character | Write it as |
| --- | --- |
| `@` | `%40` |
| `#` | `%23` |
| `/` | `%2F` |
| `:` | `%3A` |
| `?` | `%3F` |
| `%` | `%25` |
| `&` | `%26` |
| `^` | `%5E` |
| `!` | `%21` |
| `$` | `%24` |
| `+` | `%2B` |
| `=` | `%3D` |
| space | `%20` |

Or let Node encode it for you:

```bash
node -e "console.log(encodeURIComponent(process.argv[1]))" 'your-p@ss#word'
```

Example: the password `p@ss#word` becomes `p%40ss%23word`:

```
POSTGRES_URL_NON_POOLING=postgresql://postgres.abcd1234:p%40ss%23word@aws-0-ap-south-1.pooler.supabase.com:5432/postgres
```

**4. Create the database tables**

```bash
npm run db:migrate
```

This reads `.env.local`, runs every file in `supabase/migrations/` in order and records each one, so running it again is safe. It also creates the private `workloop` file bucket and the security rules.

**5. Start Workloop**

```bash
npm run dev                    # development, http://localhost:3000
# or, for production:
npm run build && npm start
```

Open the site. The **Setup** screen checks the settings and the database, then asks for your `WORKLOOP_SECRET` to create the Owner account.

**6. Host it (optional).** On Vercel, import the repo, add the same variables under Project → Settings → Environment Variables, and deploy. Vercel runs `vercel-build`, which migrates the database before each build. On another Node host, run `npm run db:migrate` before each `npm run build`.

## Local setup (run it on your computer)

Two ways. Pick one.

### Option A: your computer + a Supabase project in the cloud (no Docker)

The simplest way on a Mac or PC. Follow [Manual setup](#manual-setup-your-own-supabase-project) steps 1 to 5 and stop there. Your laptop runs the app; the database, sign-in and files live in your Supabase project.

Tips:
- Use the **Session pooler** connection string for `POSTGRES_URL_NON_POOLING`. The "Direct connection" string needs IPv6, which many home networks don't have.
- Use a separate Supabase project for testing, not the one your team uses.

### Option B: everything on your computer (Docker)

Needs Node.js 22+ and Docker Desktop. The Supabase CLI is already a dev dependency.

```bash
git clone https://github.com/Mahesh1356/workloop.git && cd workloop
npm install

# Start Postgres, Auth, Storage and Realtime in Docker.
# If downloads from ghcr.io fail, add SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io in front.
npx supabase start

npx supabase status -o env     # prints the local URL and keys
cp .env.example .env.local
```

Fill `.env.local` with the values from `npx supabase status -o env`:

| `.env.local` | From `npx supabase status -o env` |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `API_URL` (`http://127.0.0.1:54321`) |
| `SUPABASE_PUBLISHABLE_KEY` | `PUBLISHABLE_KEY` |
| `SUPABASE_SECRET_KEY` | `SECRET_KEY` |
| `SUPABASE_JWT_SECRET` | `JWT_SECRET` |
| `POSTGRES_URL_NON_POOLING` | `DB_URL` (`postgresql://postgres:postgres@127.0.0.1:54322/postgres`) |

Add `WORKLOOP_SECRET` (any 32+ characters locally), then:

```bash
npm run db:migrate             # or: npx supabase db reset
npm run dev                    # http://localhost:3000 → Setup screen
```

Stop everything later with `npx supabase stop`.

### Tests

```bash
npm run typecheck && npm run lint
npm run test:unit
npm run test:api               # needs Option B running, plus `npm run dev`
npm run test:e2e               # browser tests; first run: npx playwright install chromium
```

API and browser tests create their own users and projects, so run them against a local or test database only. How the code is organised: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Every setting: [docs/configuration.md](docs/configuration.md).

## Where to find each value in Supabase

Open your project in the [Supabase dashboard](https://supabase.com/dashboard):

| Value | Where |
| --- | --- |
| Project URL | **Project Settings → Data API** (Project URL), or the **Connect** button at the top |
| Publishable key and secret key | **Project Settings → API Keys**. Older projects show `anon` and `service_role` under the **Legacy API Keys** tab; those work too. |
| Legacy JWT Secret (optional) | **Project Settings → JWT Keys → Legacy JWT Secret** tab. Press reveal and copy. |
| Database connection string | The **Connect** button at the top → **Connection String** → **Session pooler** (works on IPv4). Replace `[YOUR-PASSWORD]` with your database password, URL-encoded. |
| Database password | Set when you created the project. Forgot it? **Project Settings → Database → Reset database password**. |

Supabase moves things around from time to time. If a menu name differs, search the dashboard for the value's name.

## Roles and permissions

Every person has a **workspace role**, and every person or team added to a project has a **project role**. Workloop starts with the roles most teams use in Jira:

| Workspace role | What it's for |
| --- | --- |
| Owner | Full control, including transferring ownership. Locked. |
| Admin | People, teams, settings, integrations and full access to every project. |
| Member | Works in projects and docs, and can create new ones. |
| Guest | Only the projects they're added to. Good for clients and contractors. |

| Project role | What it's for |
| --- | --- |
| Project admin | Everything in the project, including settings, members and integrations. |
| Developer | Creates, edits, moves and assigns tickets; plans sprints and milestones. |
| Reporter | Creates tickets and comments; edits only their own tickets. |
| Viewer | Reads the project and comments. |

Admins can edit these in **Settings › Roles**, or create their own (for example "QA" or "Team lead") with a checklist of permissions. Each role has an access level (Admin, Member, Guest or Viewer), and its permissions can only narrow what that level allows, so a custom role never gives more than its level. Default roles keep their level and can't be deleted; a custom role can be deleted once you pick a role to move its people to.

The permissions are checked in the database, so the app, the API and AI connection tokens all follow them; a token never does more than its owner's role allows. Workspace members on a project that's open to the whole workspace get the Developer role unless you add them with another role. Existing people kept their access: owners, admins, members and guests moved to the matching default roles, and project members to Project admin, Developer or Viewer.

## GitHub and Bitbucket

Link commits, branches and pull requests to tickets. Mention a ticket key such as `WL-12` in a branch name, a commit message or a pull request title, and it shows in the ticket's **Development** section. Each repository sends a webhook to Workloop; there's no app to install. Works with **GitHub** and **Bitbucket Cloud** (Bitbucket Data Center isn't supported).

In a project, open **Integrations** → **Connect a repository** (project admins), pick GitHub or Bitbucket, and copy the address and secret it shows. The secret is shown once; generate a new one from the connection's menu if you lose it.

**GitHub:** repository **Settings → Webhooks → Add webhook**. Paste the **Payload URL**, set **Content type** to `application/json`, paste the **Secret**, choose **Let me select individual events**, tick **Pull requests** and **Pushes**, keep **Active** ticked, then **Add webhook**. GitHub sends a ping right away, and the connection shows as connected.

**Bitbucket Cloud:** open the repository, choose **More actions (…)** next to its name, then **Settings → Webhooks** (under Workflow) **→ Add webhook**. Give it a title, paste the **URL** and the **Secret** (paste Workloop's; don't use Generate secret), choose **Choose from a full list of triggers**, tick **Repository → Push** and **Pull Request → Created, Updated, Merged, Declined**, then **Save**.

Options per connection:

- **Move tickets to Done when the pull request merges** (on by default).
- **Also on "fixes WL-12" commits** pushed to the main branch.

Limits: Bitbucket sends at most the 5 newest commits of each push, so older commits in a big push aren't linked (the branch and pull request still are). GitHub sends up to 2048, and Workloop links the newest 200. Deliveries over 4.5 MB are refused, which is Vercel's request limit.

History shows these changes as made by GitHub or Bitbucket, and follows the history on/off switch. Each connection lists its recent deliveries so you can see what arrived and why something was ignored.

## AI connection (MCP)

Workloop is a [Model Context Protocol](https://modelcontextprotocol.io) server, so AI apps such as Claude can read and update your tickets and docs. The AI works **as the person who made the token**: it sees and changes only what that person can, every change shows in history under their name, and the same rate limits apply.

**Needs:** `SUPABASE_JWT_SECRET` set on the server (Supabase → Project Settings → JWT Keys → Legacy JWT Secret).

### 1. Turn it on (an admin)

Settings → **AI connection** → switch on **Allow the AI connection**. There you can also:

- make it **read-only** (AI apps can look things up but not create, change or comment),
- turn it off for a **team**, or on or off for one **person** (a person's own setting wins over their team's),
- see who has tokens. Turning the main switch off stops every token at once.

### 2. Make a token (each person)

Settings → **Profile** → **AI connection** → **New token**. Name it after the app, pick what it may do and when it expires, and copy it right away: Workloop shows it only once and stores only a hash. Revoke it there at any time. Up to 10 tokens per person.

| Permission | Lets the AI |
| --- | --- |
| **Read** (always on) | See projects, tickets, docs and people the person can see |
| **Write** | Create and change things: tickets, docs, sprints, milestones, labels, statuses, members, invites and more |
| **Delete** | Move things to the trash and remove members, labels, fields and the like |

On top of the token's permissions, the person's own role and access apply to every call, and an admin's **read-only** switch blocks all changes.

### 3. Add Workloop to your AI app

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

### What the AI can do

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

## Troubleshooting

- **The Setup screen says variables are missing.** Restart `npm run dev` after editing `.env.local`; Next.js reads it only at start. On Vercel, redeploy after adding variables.
- **Setup says "Database migrations have not run".** Run `npm run db:migrate` and read its output. On Vercel, open the build log.
- **`db:migrate` says "password authentication failed" or "invalid URL".** Check the password, and URL-encode any special characters (see above).
- **`db:migrate` times out or says `ENETUNREACH` / `getaddrinfo`.** You're using the IPv6-only Direct connection string. Use the **Session pooler** string instead.
- **`db:migrate` says "No POSTGRES_URL_NON_POOLING or DATABASE_URL set; skipping".** The variable is missing from `.env.local`, or you ran the command from another folder.
- **Live co-editing doesn't connect** (docs still save). Add `SUPABASE_JWT_SECRET` from the Legacy JWT Secret tab and restart.
- **"Too many attempts" when signing in.** Sign-in allows 5 tries per 15 minutes per email and per network. Wait 15 minutes.

## Updating

Nothing updates by itself. When a new release is out, owners and admins see a banner with the release notes. **Update** opens the "Update Workloop" action in your own GitHub repo; one click merges the release and Vercel deploys it. If you changed the code and the merge conflicts, the action opens a pull request instead. See [docs/updating.md](docs/updating.md).

## Support Workloop

Workloop is free and built by one developer. If it saves your team money, please consider [sponsoring on GitHub](https://github.com/sponsors/Mahesh1356). Ideas and bug reports are welcome in [Issues](https://github.com/Mahesh1356/workloop/issues); questions can go to mahesh@seozial.com.

## Contributing

Pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md) first. Security problems: please follow [SECURITY.md](SECURITY.md) and report privately.

## License

[MIT](LICENSE) © 2026 Mahesh M

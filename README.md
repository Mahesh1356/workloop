<div align="center">

<a href="https://github.com/Mahesh1356/workloop">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/logo-dark.svg">
    <img src="public/brand/logo-light.svg" alt="Workloop logo" width="88" height="88">
  </picture>
</a>

<h1>Workloop</h1>

<p><strong>Plan, track and ship work with zero per-seat fees.</strong></p>

<p>Open source boards, backlogs, sprints, milestones and live docs for small teams.<br>
Runs on your own Vercel and Supabase in about ten minutes, and your data stays in your own database.</p>

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-111111?style=flat-square" alt="MIT licence"></a>
  <a href="https://github.com/Mahesh1356/workloop/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Mahesh1356/workloop/ci.yml?branch=main&style=flat-square&label=tests" alt="Tests"></a>
  <a href="https://github.com/Mahesh1356/workloop/releases"><img src="https://img.shields.io/github/v/release/Mahesh1356/workloop?style=flat-square&color=555555&label=release" alt="Latest release"></a>
  <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-welcome-555555?style=flat-square" alt="Pull requests welcome"></a>
</p>

<p>
  <a href="#deploy-in-one-click">Deploy</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#documentation">Docs</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="SECURITY.md">Security</a>
</p>

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FMahesh1356%2Fworkloop&env=WORKLOOP_SECRET&envDescription=32%20random%20bytes.%20Generate%20one%20on%20the%20Workloop%20site%20or%20with%3A%20openssl%20rand%20-base64%2032.%20Save%20it%20somewhere%20safe.&envLink=https%3A%2F%2Fgithub.com%2FMahesh1356%2Fworkloop%2Fblob%2Fmain%2Fdocs%2Fdeploy.md%23workloop_secret&project-name=workloop&repository-name=workloop&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22supabase%22%2C%22productSlug%22%3A%22supabase%22%7D%5D)

</div>

> Before you press the button, make a `WORKLOOP_SECRET` (32 random bytes) and save it somewhere safe:
> `openssl rand -base64 32`, or use the generator on the Workloop website. Vercel asks for it during the deploy.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/board-dark.png">
    <img src="docs/images/board-light.png" alt="The Workloop board: tickets in To do, In progress, In review and Done for the active sprint" width="100%">
  </picture>
</p>

## Features

- **Projects** with Scrum (sprints, story points, burndown, velocity) or Kanban (work-in-progress limits)
- **Tickets** with types, custom statuses, priorities, labels, custom fields, subtasks, links ("blocks", "duplicates") and comments with @mentions
- **Board, list and backlog** views, saved filters, keyboard shortcuts and a command menu
- **Milestones and releases** with progress that updates as tickets close
- **Docs spaces** with live co-editing, version history and public links
- **People and access:** Jira-style default roles plus your own custom roles, teams, private projects, members limited to selected projects, and invite links ([roles](docs/roles.md))
- **Security:** two-step sign-in (and an option to require it), rate limits, an append-only activity log, and every permission checked by the API *and* by the database (row level security)
- **GitHub and Bitbucket:** commits, branches and pull requests that mention a ticket key show on the ticket, and merged pull requests can move tickets to Done ([integrations](docs/integrations.md))
- **Chat notifications:** ticket, sprint and doc updates in Slack, Microsoft Teams, Discord or Google Chat, or signed JSON to your own webhook, with retries and a delivery log ([notifications](docs/integrations.md#chat-and-webhook-notifications))
- **Slack, Teams and Intercom apps:** create tickets from messages and conversations, see ticket previews, and keep Intercom conversations told about status changes ([chat apps](docs/integrations.md#chat-apps-slack-microsoft-teams-and-intercom-two-way))
- **AI connection (MCP):** let Claude, ChatGPT, Claude Code, Grok Build (Cursor), VS Code, Antigravity and other AI apps read and update tickets and docs as you. They sign in with Workloop in the browser, with one-click install links where the app has them; personal tokens remain as a fallback. An admin can switch it off or make it read-only ([AI connection](docs/ai-connection.md))
- **Automations:** flows on a visual canvas with triggers, conditions, actions, approvals and waits, a templates gallery, test runs, run logs and loop protection; your own Claude or ChatGPT can build them too ([automations](docs/automations.md))
- **Works offline (read-only)** and installs like an app
- **Updates on your terms:** a banner tells admins about new releases; one click runs the update in your own GitHub repo

## Deploy in one click

The easiest way. Vercel creates the Supabase project for you and fills in its keys.

1. Make your `WORKLOOP_SECRET` and save it somewhere safe:
   ```bash
   openssl rand -base64 32
   ```
2. Press **Deploy with Vercel** at the top of this page. Vercel copies this repo into your GitHub account and asks you to add **Supabase**. That creates the database and sets `NEXT_PUBLIC_SUPABASE_URL`, the keys, `SUPABASE_JWT_SECRET` and `POSTGRES_URL_NON_POOLING` for you.
3. Paste your secret when Vercel asks for `WORKLOOP_SECRET`, then deploy. The build runs the database migrations first (`vercel-build` = `db:migrate` + `next build`). If a migration fails, the build fails and nothing changes.
4. Open your new site. The **Setup** screen checks the settings and the database, then asks for the secret to create the Owner account.
5. Onboarding asks for your company name, creates your first project and gives you invite links for your team.

More detail: [docs/deploy.md](docs/deploy.md). Before you rely on the free plans, read [running on the free plans](docs/self-hosting.md#running-on-the-free-plans).

## Quick start

Copy and run these in order. Each block says where it fits. The full guide, with screenshots of every Supabase screen, is in [docs/self-hosting.md](docs/self-hosting.md).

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

# URL-encode your database password if it has special characters (@ # / : ? % &).
node -e "console.log(encodeURIComponent(process.argv[1]))" 'your-p@ss#word'
```

**3. Fill in `.env.local`** with your Supabase values (see [where to find each value](docs/self-hosting.md#where-to-find-each-value-in-supabase)):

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
vercel env add CRON_SECRET production          # optional: daily trash clean-up and notification retries (openssl rand -hex 32)
vercel --prod                                  # builds: db:migrate, then next build
```

**7. Check it works**

```bash
curl http://localhost:3000/api/health          # {"ok":true,...}
npm run typecheck && npm run lint && npm run test:unit
```

## Documentation

| Guide | What's in it |
| --- | --- |
| [Deploy on Vercel](docs/deploy.md) | The one-click deploy, step by step |
| [Self-hosting](docs/self-hosting.md) | Your own Supabase project, running locally, where each value lives, free plan notes, troubleshooting |
| [Configuration](docs/configuration.md) | Every environment variable and setting |
| [Roles and permissions](docs/roles.md) | Default roles, custom roles and how permissions are checked |
| [Integrations](docs/integrations.md) | GitHub and Bitbucket, chat notifications, and the Slack, Teams and Intercom apps |
| [Automations](docs/automations.md) | Flows, templates, approvals, webhooks, due date reminders, Ask AI and REST tokens |
| [AI connection (MCP)](docs/ai-connection.md) | Connect Claude, ChatGPT, Claude Code, Grok Build (Cursor), VS Code, Antigravity and other AI apps |
| [Updating](docs/updating.md) | How releases reach your deploy, and the one-click update |
| [Updating by hand](docs/manual-update.md) | Back up, update from your computer or another host, check, and go back |
| [Releasing](docs/releasing.md) | How maintainers publish a release |
| [Architecture](docs/ARCHITECTURE.md) | How the code is organised |

## Updating

Nothing updates by itself. When a new release is out, owners and admins see a banner with the release notes. **Update** opens the "Update Workloop" action in your own GitHub repo; one click merges the release and Vercel deploys it. If you changed the code and the merge conflicts, the action opens a pull request instead. See [docs/updating.md](docs/updating.md). To update by hand instead (from your computer, or on a host other than Vercel), see [docs/manual-update.md](docs/manual-update.md).

## Contributing

Pull requests are welcome. Every change comes in as a pull request from your own fork; the tests run on it, and only the maintainer can merge into `main`. Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md) first.

## Security

Please don't open a public issue for security problems. Follow [SECURITY.md](SECURITY.md) to report them privately.

## Support Workloop

Workloop is free and built by one developer. If it saves your team money, please consider [sponsoring on GitHub](https://github.com/sponsors/Mahesh1356). Ideas and bug reports are welcome in [Issues](https://github.com/Mahesh1356/workloop/issues); questions can go to mahesh@seozial.com.

## License

[MIT](LICENSE) © 2026 Mahesh M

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
- **Works offline (read-only)** and installs like an app
- **Updates on your terms:** a banner tells admins about new releases; one click runs the update in your own GitHub repo

## Deploy

1. Make your `WORKLOOP_SECRET` and save it.
2. Press **Deploy with Vercel**. Vercel copies this repo into your GitHub account and asks you to add **Supabase** (it creates the database and fills in its keys for you).
3. Paste your secret when asked, then deploy. Database migrations run automatically during the build.
4. Open your new site. The **Setup** screen checks everything, then asks for the secret to create the Owner account.
5. Onboarding asks for your company name, creates your first project and gives you invite links for your team.

Step-by-step guide with screenshots and troubleshooting: [docs/deploy.md](docs/deploy.md).

### Free plan notes (please read)

Workloop runs on the free plans of Vercel and Supabase, with real limits:

- **Supabase Free pauses a project after 1 week without use.** Anyone opening Workloop wakes it, but the first visit after a pause is slow, and a paused project can't be reached until it resumes.
- **500 MB database** and **1 GB file storage** on Supabase Free. Workloop shows how much you use in Settings → Media library, and marks features that use extra space.
- **No automatic backups** on Supabase Free. For company use we recommend Supabase Pro (about $25 a month), which adds daily backups and no pausing.
- We could not confirm whether Vercel's Hobby plan allows company use; check Vercel's current terms for your situation.

## Updating

Nothing updates by itself. When a new release is out, owners and admins see a banner with the release notes. **Update** opens the "Update Workloop" action in your own GitHub repo; one click merges the release and Vercel deploys it. If you changed the code and the merge conflicts, the action opens a pull request instead. See [docs/updating.md](docs/updating.md).

## Local development

Requirements: Node.js 22, Docker, and the Supabase CLI (installed as a dev dependency).

```bash
git clone https://github.com/Mahesh1356/workloop.git && cd workloop
npm install

# Start a local Supabase (Postgres, Auth, Storage, Realtime).
# If pulling images from ghcr.io fails, use Docker Hub instead:
SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io npx supabase start

cp .env.example .env.local   # fill in the values printed by `npx supabase status`
npm run db:migrate           # or: npx supabase db reset
npm run dev                  # http://localhost:3000 → Setup screen
```

Tests:

```bash
npm run typecheck && npm run lint
npm run test:unit
npm run test:api     # needs the local Supabase and `npm run dev` running
```

How the code is organised: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). All settings: [docs/configuration.md](docs/configuration.md).

## Support Workloop

Workloop is free and built by one developer. If it saves your team money, please consider [sponsoring on GitHub](https://github.com/sponsors/Mahesh1356). Ideas and bug reports are welcome in [Issues](https://github.com/Mahesh1356/workloop/issues); questions can go to mahesh@seozial.com.

## Contributing

Pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md) first. Security problems: please follow [SECURITY.md](SECURITY.md) and report privately.

## License

[MIT](LICENSE) © 2026 Mahesh M

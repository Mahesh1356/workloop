# Deploying Workloop

Workloop runs on two services you control: **Vercel** (the app) and **Supabase** (the database, sign-in and file storage). Both have free plans. The whole setup takes about ten minutes and needs no command line.

<a id="workloop_secret"></a>

## 1. Make your WORKLOOP_SECRET

`WORKLOOP_SECRET` is 32 random bytes that belong to your deploy. Workloop uses it to:

- prove you own a fresh deploy (the Setup screen asks for it before creating the Owner account),
- sign short-lived tokens, and encrypt the few secrets Workloop stores (for example an SMTP password).

Make one in either of these ways:

- the generator on the Workloop website (it runs in your browser and sends nothing anywhere), or
- a terminal: `openssl rand -base64 32` (or `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`).

**Save it in your password manager.** If it is lost, no tickets or docs are lost, but you will need to re-enter the settings it protects. Vercel's docs advise against putting secrets in the Deploy link, so you paste it yourself in step 3.

## 2. Press "Deploy with Vercel"

The button on the website and in the README opens Vercel with everything filled in:

- **Repository:** Vercel copies Workloop into your own GitHub account (a copy, not a fork) named `workloop`.
- **Supabase:** Vercel asks you to add the Supabase integration. This creates a Supabase organization and project linked to your Vercel team and copies its keys (`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_*` keys, `POSTGRES_URL_NON_POOLING`, `SUPABASE_JWT_SECRET`, ...) into the project's environment variables. Pick the region closest to your team.
- **Environment variable:** paste your `WORKLOOP_SECRET`.

## 3. Build

Vercel runs `npm run vercel-build`, which:

1. runs the database migrations (`scripts/migrate.ts`): each new SQL file in `supabase/migrations` runs inside a transaction, under a lock so two builds never migrate at once, and is recorded in `schema_migrations`;
2. builds the Next.js app.

If a migration fails, the build fails and **nothing changes** for your users: the previous deploy keeps running against the unchanged database.

## 4. First visit: Setup

Open your new `*.vercel.app` address. The Setup screen checks the database, the keys and the secret, then asks for:

- your name, work email and a password (at least 10 characters),
- your `WORKLOOP_SECRET`.

This creates the **Owner** account. Setup can only run once; afterwards it sends everyone to sign in.

## 5. Onboarding

Owners and admins see a short onboarding:

1. **Company** name and an optional logo.
2. **First project**: name, ticket key (suggested from the company name, `WL` by default), Scrum or Kanban, sprint length and point scale.
3. **Invite your team**: create one link per person with a role. Workloop doesn't email them (yet); copy each link into your team chat or email. Links work once and expire after 7 days.

## Recommended next steps

Shown as a checklist in Settings:

- **Custom domain:** in Vercel → your project → Settings → Domains, add e.g. `work.example.com` and follow the DNS instructions. Redeploy once (Deployments → ⋯ → Redeploy): Vercel then reports the new domain to Workloop, and invite links, notifications and chat apps use it. You don't need `APP_URL` for this; set it only to pick a different address.
- **Require two-step sign-in:** Settings → Security (owner only; set up your own first).
- **Updates:** if Workloop can't tell which repository it was deployed from, set `WORKLOOP_DEPLOY_REPO` to your copy (e.g. `acme/workloop`) so one-click update finds it. See [updating.md](updating.md).
- **Backups:** Supabase Free has none. For company use, upgrade the Supabase project to Pro (daily backups, no pausing).

## Free plan limits

- Supabase Free **pauses a project after 1 week without use**. Opening Workloop starts it again, but the first load after a pause can take a while.
- **500 MB database, 1 GB file storage.** Settings → Media library shows your usage. History of ticket and doc changes uses database space; admins can switch it off in Settings → General → History.
- **No automatic backups** on Free.
- We could not confirm whether Vercel's Hobby plan allows company use. Check Vercel's current terms.

## Moving to another Vercel account

1. Import the same GitHub repository in the new Vercel account (Add New → Project).
2. Copy **all** environment variables from the old project, including `WORKLOOP_SECRET` (it must be the same value). Keep pointing at the same Supabase project.
3. Deploy. Setup sees the existing workspace and goes straight to sign-in.
4. Move your custom domain to the new project, then delete the old one.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| Build fails at `[migrate] No database URL` | The Supabase integration isn't connected. Add it in Vercel → Storage, or set `POSTGRES_URL_NON_POOLING`. |
| Build fails at `[migrate] FAILED <file>` | The error message names the problem. Nothing was changed. Open an issue with the log if it's not something you changed. |
| Setup says a variable is missing | Add it in Vercel → Settings → Environment Variables, then redeploy. See [configuration.md](configuration.md). |
| "That secret doesn't match" | Paste exactly the `WORKLOOP_SECRET` value from Vercel's environment variables. |
| Very slow first load | Your Supabase Free project was paused and is waking up. |

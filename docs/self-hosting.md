# Self-hosting Workloop

How to run Workloop on your own Supabase project, on your computer, and what to do when something goes wrong. The short version is the "Quick start" in the [README](../README.md#quick-start).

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
| `SUPABASE_JWT_SECRET` | Optional | The **Legacy JWT Secret**. Needed for live co-editing of docs, the instant notification bell, the AI connection and the Slack, Teams and Intercom apps. Without it, docs still save normally and the bell refreshes every 30 seconds. |
| `APP_URL` | Optional | Your site's public address (for example `https://work.example.com`). Without it, Workloop saves the address you set it up on, and after a move to a new domain an admin gets a "Use this address" prompt. You can also change it in **Settings → General → Site address**. |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Optional | Your own key pair for browser push notifications. Not needed: without them Workloop makes the keys from `WORKLOOP_SECRET`. |
| `CRON_SECRET` | Optional | Lets the daily Vercel Cron job empty the trash (see "Trash" below). Notifications don't need it: the database scheduler set up on deploy uses a key made from `WORKLOOP_SECRET` ([notifications](integrations.md#delivery-retries-and-the-log)). Make one with `openssl rand -hex 32`. |
| `WORKLOOP_DEPLOY_REPO` | Optional | Your copy of the repo on GitHub (`owner/repo`). Set it if Workloop can't tell which repository it was deployed from, so one-click update finds it. |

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

API and browser tests create their own users and projects, so run them against a local or test database only. How the code is organised: [docs/ARCHITECTURE.md](ARCHITECTURE.md). Every setting: [docs/configuration.md](configuration.md).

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

## Running on the free plans

### Free plan notes (please read)

- **Supabase Free pauses a project after 1 week without use.** The first visit after a pause is slow, and a paused project can't be reached until it resumes.
- **500 MB database and 1 GB file storage** on Supabase Free. Workloop shows your usage in Settings → Media library and marks features that use extra space.
- **No automatic backups** on Supabase Free. For company use, Supabase Pro (about $25 a month) adds daily backups and no pausing.
- We could not confirm whether Vercel's Hobby plan allows company use; check Vercel's current terms.

### Trash is emptied after 30 days

Tickets, docs, milestones, projects, docs spaces and forms in the trash are deleted for good 30 days after they were trashed, together with their uploaded files. A form takes its responses with it; tickets made from them stay.

- **On Vercel:** `vercel.json` has one daily Cron job (the Hobby plan allows one) that calls `/api/v1/cron/purge-trash`. Add a `CRON_SECRET` environment variable and Vercel sends it with every call; without it the route refuses all calls.
- **Anywhere else, or without `CRON_SECRET`:** when an admin opens the Projects page or a docs space, or has a form that is due, Workloop empties old trash in the background, at most once every 12 hours.
- **Run it yourself:** `curl -H "Authorization: Bearer $CRON_SECRET" https://YOUR-SITE/api/v1/cron/purge-trash`

### Anonymous usage statistics

Once a day, Workloop sends anonymous counts (which features and pages are used, how many people are active) to the Workloop team. It is on by default, needs no setup, and never sends text, names, emails or ids. An admin can turn it off, and see exactly what is sent, in **Settings → Privacy**. On a staging copy or in CI, set `DO_NOT_TRACK=1` and nothing is sent from that copy. Details: [usage-statistics.md](usage-statistics.md).

### Calendar sync

The Calendar reads members' Google or Outlook calendars (see [meetings.md](meetings.md)). Google and Microsoft send change pings to `/api/v1/calendar/push/google` and `/api/v1/calendar/push/microsoft`, which need `APP_URL` to be a public `https://` address. Without one (for example on localhost), calendars are read again every 10 minutes by the scheduler instead.

### Forgotten passwords

Everyone has to save 10 one-time recovery codes: new accounts get them right after setup or accepting an invite, and existing accounts are asked before they continue. New codes can be made in **Settings › Profile › Recovery codes**. A code is used from **Forgot password?** on the sign-in page. No email setup is needed. Codes are tied to `WORKLOOP_SECRET`: changing it makes all codes stop working. If the only admin is locked out without codes, follow the [step-by-step Supabase reset guide](https://workloop.seozial.com/docs/reset-password).

## Troubleshooting

- **The Setup screen says variables are missing.** Restart `npm run dev` after editing `.env.local`; Next.js reads it only at start. On Vercel, redeploy after adding variables.
- **Setup says "Database migrations have not run".** Run `npm run db:migrate` and read its output. On Vercel, open the build log.
- **`db:migrate` says "password authentication failed" or "invalid URL".** Check the password, and URL-encode any special characters (see [Manual setup](#manual-setup-your-own-supabase-project)).
- **`db:migrate` times out or says `ENETUNREACH` / `getaddrinfo`.** You're using the IPv6-only Direct connection string. Use the **Session pooler** string instead.
- **`db:migrate` says "No POSTGRES_URL_NON_POOLING or DATABASE_URL set; skipping".** The variable is missing from `.env.local`, or you ran the command from another folder.
- **Live co-editing doesn't connect** (docs still save). Add `SUPABASE_JWT_SECRET` from the Legacy JWT Secret tab and restart.
- **"Too many attempts" when signing in.** Sign-in allows 5 tries per 15 minutes per email and per network. Wait 15 minutes.

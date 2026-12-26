# Configuration

Workloop is configured with environment variables (Vercel → your project → Settings → Environment Variables). After changing one, redeploy.

Everything else (workspace name, logo, week start, date format, defaults for new projects, two-step rule, history recording) is in **Settings** inside the app.

## Required

| Variable | What it is |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL, e.g. `https://abcd1234.supabase.co`. Set by the Supabase integration. |
| `SUPABASE_PUBLISHABLE_KEY` or `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase publishable (anon) key. Used by the server only; the browser never talks to Supabase directly. |
| `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` | Supabase secret (service role) key. Server only, used for first-run setup, accepting invites, public doc links and notifications. |
| `WORKLOOP_SECRET` | 32 random bytes (at least 32 characters). See [deploy.md](deploy.md#workloop_secret). Keep it safe and keep it the same when moving accounts. |
| `POSTGRES_URL_NON_POOLING` (or `DATABASE_URL`) | Direct Postgres connection used by the migration step during the build. Set by the Supabase integration. |

## Recommended

| Variable | What it is |
| --- | --- |
| `SUPABASE_JWT_SECRET` | Supabase's JWT secret (Project Settings → API). Signs 5-minute tokens for live co-editing of docs. Without it, docs still work but not live together. Set by the integration. |
| `APP_URL` | Optional. Your public address, e.g. `https://work.example.com`. Without it, Workloop uses Vercel's production domain on Vercel (your shortest custom domain, after the next deploy), and elsewhere the address saved at first-run setup, which admins can change in **Settings → General → Site address** (Workloop offers to switch when an admin opens it at a new address). |
| `WORKLOOP_DEPLOY_REPO` | Your copy of the repository, `owner/repo` (e.g. `acme/workloop`). One-click update uses it as the repository to update; without it Workloop uses the one Vercel reports it was deployed from. |

## Optional

| Variable | What it is |
| --- | --- |
| `WORKLOOP_RELEASES_REPO` | Where update checks look for releases. Default `Mahesh1356/workloop`. |
| `GITHUB_TOKEN` | Only if the releases repository is private: a read-only token for the update check. |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Optional. Browser push notifications work without them: Workloop makes the keys from `WORKLOOP_SECRET`. Set both only to use your own pair (`npx web-push generate-vapid-keys`). Changing `WORKLOOP_SECRET` (when these aren't set) means everyone turns browser notifications on again. |
| `MOBILE_MIN_APP_VERSION` | Optional. The oldest Workloop phone app version this server works with, like `0.2.0` (default `0.1.0`). Older apps ask people to update. See [mobile-app.md](mobile-app.md). |
| `WORKLOOP_DISABLE_RATE_LIMITS` | `1` turns rate limits off. For local testing only; never in production. |

## Security headers

`next.config.ts` sends a Content Security Policy and other headers on every page:

- `Content-Security-Policy`: only your own site, plus your Supabase URL for images (signed storage links) and live editing (`wss://`). Frames are blocked.
- `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera, microphone, location and payments off).

If you add a script or image from another site, extend the policy in `next.config.ts`.

## Local development

Copy `.env.example` to `.env.local` and fill it from `npx supabase status`. The local Supabase keys are public demo keys and must never be used in production.

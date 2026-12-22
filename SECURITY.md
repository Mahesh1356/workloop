# Security policy

## Reporting a problem

**Please don't open a public issue for security problems.** Email **mahesh@seozial.com** with:

- what you found and where (file, endpoint or screen),
- steps to reproduce, and what an attacker could do,
- the Workloop version (Settings → About) if you know it.

You can also use GitHub's private vulnerability reporting on this repository ("Security" tab → "Report a vulnerability").

You'll get a reply within a few days. Once a fix is ready we publish a release marked as a **security fix**: every Workloop deploy then shows admins an update banner that can't be dismissed until they update. We credit reporters in the release notes unless you'd rather stay anonymous.

## Supported versions

Only the latest release gets security fixes. Workloop has no rollbacks, so please keep your deploy up to date.

## What's in scope

- Access control: seeing or changing data across projects, spaces or roles without permission
- Authentication, two-step sign-in, invites and session handling
- Injection (SQL, HTML/XSS), CSRF, file upload problems
- Leaks of keys or tokens to the browser

Problems in Vercel or Supabase themselves should go to those companies.

## How Workloop protects data (summary)

- Every API call runs as the signed-in person; Postgres row level security re-checks every read and write.
- The Supabase secret key is used only for first-run setup, accepting invites, public doc links (after a token check) and notification fan-out.
- Session cookies are httpOnly; the browser never sees a Supabase key.
- Strict security headers (CSP, HSTS, frame blocking), Origin checks on writes, rate limits on sign-in, two-step codes, invites, uploads and the API.
- An append-only activity log of changes. Admins can turn history recording off to save space; the switch itself is always logged.

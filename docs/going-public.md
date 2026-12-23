# Going public checklist

Steps for making the Workloop repository public. Everything in "Done in the repo" is already
committed. The GitHub settings at the end are yours to turn on, in the repository's **Settings**,
once the repo is public (some of them only exist for public repos on the free plan).

## Done in the repo

- **Secret scan of the whole history (Dec 23, 2026).** Every added line in all commits on every
  branch was checked for Supabase keys, JWTs, GitHub/AWS/Stripe/Slack/Google tokens, private keys,
  database URLs with passwords, Workloop AI tokens and `password = "…"`-style assignments. Nothing
  real was found. The only matches are:
  - made-up test passwords in `tests/` (they only exist in the local test database),
  - the local Supabase URL `postgresql://postgres:postgres@127.0.0.1:54322/postgres` (the CLI's public default),
  - placeholders in the README (`YOUR-URL-ENCODED-PASSWORD`, `YOUR_WORKLOOP_TOKEN`, an example password `p@ss#word`),
  - a fake token in `tests/api/mcp.test.ts` (`wl_pat_notarealtoken…`).

  `.env`, `.env.local` and `.env.test` are ignored by git and were never committed; only
  `.env.example` (no values) is. Commits are authored as `Claude <noreply@anthropic.com>` and
  Dependabot, so no personal email address is in the history.
- **Licence and community files:** `LICENSE` (MIT), `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`,
  `SECURITY.md` (private reports to mahesh@seozial.com or GitHub's private vulnerability reporting),
  issue templates for bugs and features, a pull request template, and `.github/dependabot.yml`.
- **Cleanup (Dec 23):** removed the old one-page site (`site/`), the starter SVGs from
  create-next-app, the internal open-items notes and the unused logo source image.
- **Code owners:** `.github/CODEOWNERS` makes the maintainer (@Mahesh1356) the reviewer for every
  file, so with the ruleset below no pull request merges without your approval.
- **Checks on pull requests:** `.github/workflows/ci.yml` runs type checks, lint, unit tests,
  `npm audit`, then starts Supabase, applies the migrations, builds and runs the API tests.
- **Dependency licences:** all 307 production packages use permissive licences (MIT, ISC,
  Apache-2.0, BSD, 0BSD, CC0, MPL-2.0). Three are worth knowing and none blocks open source:
  `caniuse-lite` (browser data, CC-BY-4.0, attribution is in the package) and sharp's `libvips`
  binaries (LGPL-3.0, used as a separate library by Next.js image optimisation).
- **Assets:** the Workloop logo and icons are your own artwork (`public/brand`).
  Icons come from Lucide (ISC) and the Geist font is loaded by Next.js from Google Fonts (SIL OFL).
  No paid UI kit is used in the app.

## Before you flip the switch

- [ ] Read the README top to bottom once as a stranger would; the Deploy button already points at
      `Mahesh1356/workloop`, which works only once the repo is public.
- [ ] Decide whether you want commits from now on under your own name: set `git config user.name`
      and `user.email` (GitHub's `…@users.noreply.github.com` address keeps your email private).

## GitHub settings to turn on after it's public

1. **Ruleset for `main`** (Settings → Rules → Rulesets → New ruleset → New branch ruleset).
   Free private repos don't enforce rulesets, so do this right after the repo is public.
   - **Ruleset name:** `Protect main`. **Enforcement status:** Active.
   - **Bypass list:** add **Repository admin** only (that's you). Nobody else can skip the rules.
   - **Target branches:** Add target → *Include default branch*.
   - **Rules**, tick:
     - **Restrict deletions.**
     - **Require a pull request before merging**, then under it:
       - Required approvals: **1**.
       - **Dismiss stale pull request approvals when new commits are pushed.**
       - **Require review from Code Owners.**
       - **Require approval of the most recent reviewable push.**
       - **Require conversation resolution before merging.**
     - **Require status checks to pass**, then under it:
       - Tick **Require branches to be up to date before merging**.
       - *Add checks* and pick only **All checks passed**. That one check waits for every CI
         job (typecheck, lint, unit tests, database and API tests, production build, browser
         tests, dependency review and CodeQL), so the list never needs changing when jobs are
         added or renamed. It appears after CI has run once on a pull request; if it isn't listed
         yet, save the ruleset without it and add it after the first pull request runs.
     - **Block force pushes.**
   - Press **Create**. The "Your main branch isn't protected" banner on the repo page goes away.
2. **Secret scanning and push protection** (Settings → Code security): turn on *Secret scanning*
   and *Push protection*, so a key pushed by mistake is blocked before it lands.
3. **Dependency graph and Dependabot** (Settings → Code security): turn on *Dependency graph*
   first (the "Dependency review" check fails with "Forbidden" until it's on), then
   *Dependabot alerts* and *Dependabot security updates*. Version updates are already
   configured in `.github/dependabot.yml`.
4. **Private vulnerability reporting** (Settings → Code security): turn it on, so the
   "Report a vulnerability" button in SECURITY.md works.
5. **Code scanning:** nothing to turn on. CI already runs CodeQL on every pull request and weekly
   (the `CodeQL` job), along with GitHub's dependency review, which fails a pull request that
   adds a package with a high-severity vulnerability or a GPL/AGPL licence. Both are skipped
   while the repo is private, because GitHub offers them free only on public repos. Don't also
   pick CodeQL *Default setup*, which would run a second scan.
6. **Actions permissions** (Settings → Actions → General): under *Approval for running fork
   pull request workflows from contributors*, pick **Require approval for all external
   contributors**, and under *Workflow permissions* keep **Read repository contents** (read-only
   `GITHUB_TOKEN`).
7. **General** (Settings → General): turn on Issues and Discussions if you want them, and
   "Automatically delete head branches".

### What runs on every pull request

`.github/workflows/ci.yml` runs on each pull request, forks included, and on main:

| Job | What it checks |
| --- | --- |
| Typecheck, lint, unit tests | `next typegen` + TypeScript, ESLint, Vitest unit tests |
| Database and API tests | A fresh local Supabase, every migration from an empty database, a production build, then the API and database tests against it |
| Browser tests | The same set-up, then the Playwright journeys in headless Chromium. On failure the report, traces and screenshots are uploaded as the `playwright-report` artifact |
| Dependency review | New packages with high-severity vulnerabilities or disallowed licences (public repo only) |
| CodeQL | Security scan of the JavaScript and TypeScript code (public repo only; also weekly) |
| All checks passed | Fails if any job above failed or was cancelled. This is the one check the ruleset requires |

The workflow is safe for pull requests from strangers: it uses `pull_request` (never
`pull_request_target`), a read-only token, no repository secrets, and third-party actions pinned
to exact commits (Dependabot proposes updates monthly). A newer push to the same pull request
cancels the older run.

Only people you invite can push. Everyone else sends changes as pull requests from their fork,
which run the checks above and need your review before they merge. With the ruleset on, changes
from Claude also arrive as pull requests for you to merge, since only you can bypass it.

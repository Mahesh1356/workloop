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
- **Checks on pull requests:** `.github/workflows/ci.yml` runs type checks, lint, unit tests,
  `npm audit`, then starts Supabase, applies the migrations, builds and runs the API tests.
- **Dependency licences:** all 307 production packages use permissive licences (MIT, ISC,
  Apache-2.0, BSD, 0BSD, CC0, MPL-2.0). Three are worth knowing and none blocks open source:
  `caniuse-lite` (browser data, CC-BY-4.0, attribution is in the package) and sharp's `libvips`
  binaries (LGPL-3.0, used as a separate library by Next.js image optimisation).
- **Assets:** the Workloop logo and icons are your own artwork (`public/brand`, `docs/brand`).
  Icons come from Lucide (ISC) and the Geist font is loaded by Next.js from Google Fonts (SIL OFL).
  No paid UI kit is used in the app.

## Before you flip the switch

- [ ] `site/index.html` is the old one-page site with the earlier blue logo. Delete it, or point
      people to the new website repo instead.
- [ ] Read the README top to bottom once as a stranger would; the Deploy button already points at
      `Mahesh1356/workloop`, which works only once the repo is public.
- [ ] Decide whether you want commits from now on under your own name: set `git config user.name`
      and `user.email` (GitHub's `…@users.noreply.github.com` address keeps your email private).

## GitHub settings to turn on after it's public

1. **Branch protection for `main`** (Settings → Branches → Add branch ruleset, target `main`):
   - Require a pull request before merging, with at least 1 approval.
   - Require status checks to pass: "Typecheck, lint, unit tests" and "Database and API tests" (the CI workflow).
   - Block force pushes and deletions.
   - Optionally "Do not allow bypassing", so the rules apply to you too.
2. **Secret scanning and push protection** (Settings → Code security): turn on *Secret scanning*
   and *Push protection*, so a key pushed by mistake is blocked before it lands.
3. **Dependabot** (Settings → Code security): turn on *Dependabot alerts* and *Dependabot security
   updates*. Version updates are already configured in `.github/dependabot.yml`.
4. **Private vulnerability reporting** (Settings → Code security): turn it on, so the
   "Report a vulnerability" button in SECURITY.md works.
5. **Code scanning** (Settings → Code security → CodeQL analysis → *Default setup*): free for
   public repos and finds common security bugs in pull requests.
6. **Actions permissions** (Settings → Actions → General): "Require approval for all outside
   collaborators" for workflows from forks, and keep the default `GITHUB_TOKEN` permission read-only.
7. **General** (Settings → General): turn on Issues and Discussions if you want them, and
   "Automatically delete head branches".

Only people you invite can push. Everyone else sends changes as pull requests, which run the
checks above and need your review before they merge.

# Contributing to Workloop

Thanks for helping! Workloop is small on purpose: a solid, secure core that a team can run on free plans. Please keep that in mind when proposing features.

## How changes get in

Workloop takes changes only through pull requests, the way most open source projects do:

1. **Fork** the repository to your own GitHub account and clone your fork.
2. **Branch** from `main` (`git switch -c fix-board-drag`), make the change and commit it.
3. **Open a pull request** from your branch to `Mahesh1356/workloop:main`.
4. **Checks run:** type checks, lint, unit tests, database migrations and API tests. Pull requests from first-time contributors wait for the maintainer to approve the test run.
5. **Review:** every pull request needs the maintainer's approval (see `.github/CODEOWNERS`). New commits after an approval need a fresh review, and open review comments must be resolved.
6. **Merge:** only the maintainer merges into `main`. Nobody pushes to `main` directly, and force pushes and branch deletion are blocked.

Releases are tagged from `main` by the maintainer.

## Before you start

- For anything bigger than a small fix, open an issue first so we can agree on the approach.
- Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The short version:
  - API routes live in `src/app/api/v1/**` and always use the `route()` wrapper (auth, roles, zod validation, rate limits).
  - The browser only talks to `/api/v1`. It never gets a Supabase key.
  - Filtering, sorting and counting happen in Postgres, not in JavaScript loops.
  - Every permission is enforced twice: in the API and with row level security.

## Development setup

See [Local setup](docs/self-hosting.md#local-setup-run-it-on-your-computer) in the self-hosting guide; the [Quick start](README.md#quick-start) in the README has every command.

## Database changes

- Add a new file in `supabase/migrations/` named `<UTC timestamp>_<name>.sql`; never edit a released migration.
- **Add first, remove later:** a release may add tables, nullable columns and indexes. Renames and drops wait at least one release, until no code uses the old shape.
- Enable RLS on every new table and use the `app.*` helpers in policies.
- `security definer` functions must `set search_path = ''` and check access themselves.
- End the file with `insert into public.schema_migrations (version) values ('<timestamp>') on conflict do nothing;`
- Regenerate types: `npm run db:types`.

## Tests

- Unit tests: `tests/unit` (pure helpers).
- API tests: `tests/api`, run against the local Supabase and dev server. Cover allowed **and** denied cases for each role (owner, admin, member, guest, project viewer, signed out).
- Run `npm run typecheck`, `npm run lint` (zero warnings), `npm run check:deps` and `npm run test:unit` before opening a pull request. `npm test` also runs the API/database tests, which need the local Supabase stack (see [docs/self-hosting.md](docs/self-hosting.md)); CI runs them for you.
- Node 22 or newer (`.nvmrc`). Formatting follows `.prettierrc.json` / `.editorconfig` — format the files you touch (`npx prettier --write <files>`), not the whole repo.
- User-facing changes: add a plain-language line under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md).

## UI

- Use the components in `src/components/ui` (shadcn/ui on Radix) and `lucide-react` icons.
- Check light and dark mode and a 375 px wide phone screen.

## Commit and pull request

- Small, focused pull requests are easiest to review.
- Describe what changed and how you tested it. The pull request template has a checklist.
- By contributing you agree that your contribution is licensed under the MIT License.

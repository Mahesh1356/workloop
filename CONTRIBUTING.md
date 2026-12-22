# Contributing to Workloop

Thanks for helping! Workloop is small on purpose: a solid, secure core that a team can run on free plans. Please keep that in mind when proposing features.

## Before you start

- For anything bigger than a small fix, open an issue first so we can agree on the approach.
- Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The short version:
  - API routes live in `src/app/api/v1/**` and always use the `route()` wrapper (auth, roles, zod validation, rate limits).
  - The browser only talks to `/api/v1`. It never gets a Supabase key.
  - Filtering, sorting and counting happen in Postgres, not in JavaScript loops.
  - Every permission is enforced twice: in the API and with row level security.

## Development setup

See "Local development" in the [README](README.md).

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
- Run `npm run typecheck`, `npm run lint` and `npm test` before opening a pull request.

## UI

- Use the components in `src/components/ui` (shadcn/ui on Radix) and `lucide-react` icons.
- Check light and dark mode and a 375 px wide phone screen.

## Commit and pull request

- Small, focused pull requests are easiest to review.
- Describe what changed and how you tested it. The pull request template has a checklist.
- By contributing you agree that your contribution is licensed under the MIT License.

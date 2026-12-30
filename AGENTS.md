<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Workloop project rules

- Stack: Next.js (App Router, `src/app`), Supabase/Postgres, React Query. The browser only talks to `/api/v1`; API routes use the `route()` wrapper. See `docs/ARCHITECTURE.md`.
- Node 22+ (`.nvmrc`, `engines` in `package.json`). Install with `npm install` (`npm ci` in CI).
- Before finishing a change run: `npm run typecheck`, `npm run lint` (zero warnings allowed), `npm run check:deps`, `npm run test:unit`. `npm run test:coverage` adds a coverage summary; `npm run test:api` / `test:e2e` need the local Supabase stack (see `docs/self-hosting.md`).
- Formatting: Prettier config is in `.prettierrc.json` / `.editorconfig`; format only files you touch (`npx prettier --write <files>`) — do not reformat the whole repo in a feature change.
- Dependencies: declare everything you import and remove what you stop using; `npm run check:deps` enforces both in CI.
- Data hooks live per feature in `src/components/<feature>/hooks.ts`; shared query keys/helpers (including `invalidateKeys`) live in `src/lib/client/hooks.ts` — reuse them instead of repeating invalidation code.
- Route errors: `src/app/error.tsx`, `src/app/(app)/error.tsx`, `src/app/portal/error.tsx`, `src/app/global-error.tsx` and `src/app/not-found.tsx` share `src/components/app/error-fallback.tsx`; never show raw error messages there.
- User-facing changes get a plain-language entry under `## [Unreleased]` in `CHANGELOG.md` (Added/Changed/Fixed, with the ticket key when there is one).
- Database: new migration file per change, never edit a released one; regenerate types with `npm run db:types` (see `CONTRIBUTING.md`).

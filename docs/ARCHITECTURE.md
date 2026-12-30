# Workloop architecture and conventions

Read this before adding code. It is short on purpose.

## Shape

- **Next.js 16 App Router + TypeScript.** Pages under `src/app/(app)` are client components (`"use client"`): the
  server sends a static shell and the browser renders. This keeps Vercel CPU use low.
- **API:** route handlers under `src/app/api/v1/**/route.ts`, always wrapped with `route()` from `src/lib/api/route.ts`.
  The wrapper does: setup check, Origin check on writes, session + MFA check, role gate (`auth: "user" | "member" | "admin" | "owner" | "public" | "optional"`),
  zod validation (`params`, `query`, `body`), rate limits, `{ error: { code, message } }` errors and a `Server-Timing: cpu;dur=` header.
- **Keep handlers thin:** check → one or two Supabase queries → return. Filtering, sorting, counting and sums happen in
  Postgres (PostgREST filters, views, or SQL functions in `supabase/migrations`), never in JS loops over big lists.
- **Data access:** `ctx.db` is a Supabase client acting as the signed-in person, so row level security applies to every
  query. `ctx.service()` skips RLS and is only allowed for: first-run setup, accepting invites, public doc links (after
  the token check), notifications fan-out and migrations. Never return service-client data without your own access check.
- **Browser never talks to Supabase**, except (a) live-doc Realtime with a 5-minute doc token, (b) live notifications on
  Realtime with a 10-minute token that can only read the person's own `user:<id>` channel, and (c) one-time signed upload
  links for files over 4 MB. Those tokens carry a `wl_kind` claim, so every table policy refuses them. The browser calls `/api/v1/...` with `api/get/post/patch/del` from `src/lib/client/api.ts`.
- **Data fetching in the browser:** TanStack Query (persisted to IndexedDB by `QueryProvider`), so pages show cached data
  at once and work read-only offline. Shared hooks: `src/lib/client/hooks.ts` (`useMe`, `useProjects`, `useSpaces`, `usePeople`).
  Put feature hooks next to the feature (e.g. `src/components/items/hooks.ts`).

## Database rules

- One deploy = one company. Tables in `supabase/migrations/*.sql`. New migrations: next timestamp, add-first/remove-later,
  and append `insert into public.schema_migrations ...`.
- Every editable row has `version` (bumped by trigger). **Writes send the version they started from**; use
  `updateVersioned()` from `src/lib/api/versioned.ts`. On conflict the API returns 409 `version_conflict` with `details.current`.
  The browser merges when different fields changed, and asks "keep mine or keep theirs" when the same field changed.
- Moments are `timestamptz` (UTC). Due/target dates are plain `date` strings `YYYY-MM-DD`; never convert them through `Date` with local time
  (use `src/lib/shared/dates.ts`).
- Ranks are fractional text keys (`src/lib/shared/rank.ts`); drag-to-rank changes one row.
- Activity log rows are written by triggers automatically for every insert/update/delete on main tables. Don't write them by hand.
- Soft delete: set `deleted_at` (trash, 30-day restore). Members may trash only tickets they reported (DB trigger enforces).
- Access helpers in SQL: `app.uid()`, `app.is_admin()`, `app.project_role(id)`, `app.can_view_project`, `app.can_edit_project`,
  `app.is_project_admin`, and the same for spaces. Doc tokens (`wl_kind=doc`) are refused by all table policies.
- Regenerate types after a migration: `npm run db:types`.

## UI rules

- shadcn/ui components in `src/components/ui` (Radix based, hand-written because the shadcn registry is not reachable here).
  Use them; don't add other UI kits. Icons: lucide-react only.
- Look: Plane-like, clean, premium. Monochrome: near-black, grey and white (`primary` is near-black in light mode, near-white
  in dark). Colour only where it carries meaning (ticket types, labels, status, priority, avatars), muted via the `.tint`,
  `.tint-square` and `.status-mark` classes in `globals.css`. Surfaces: `bg-background` page, `bg-column` board/backlog
  columns, `bg-card` cards with `shadow-(--card-shadow)`. Dense but airy lists, 13–14px text,
  subtle borders, rounded-md, hover states, skeletons for loading, `Empty` component for empty states, toasts via `sonner`.
- Must work on phones: test at 375px wide. Use responsive classes (`sm:`, `md:`), sheets/drawers instead of side panels on
  mobile, horizontal scroll for boards and wide tables.
- Shared bits: `PageHeader`/`PageBody` (`src/components/common/page.tsx`), `UserAvatar`, `PriorityIcon`, `StatusIcon`,
  `DynamicIcon`, `ProjectIcon` (`src/components/common/item-meta.tsx`), `useCrumbs()` to set the top-bar breadcrumb.
- Global create dialogs: `useCreateDialogs().open("item" | "project" | "space", defaults)`.

## Tests

- `npm test` runs Vitest: unit tests (`tests/unit`), database/RLS tests and API tests (`tests/api`, `tests/db`) against the local
  Supabase started with `npx supabase start` (set `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io` if ghcr.io is blocked).
- Test helpers in `tests/helpers` create users with each role and call route handlers with real sessions.


## Usage statistics (WL-55)

- Code in `src/lib/server/usage/`. `route()` counts after the response: a route declares its event with `usage: "ticket_created"` (or adds more with `ctx.track()`), and only successful requests count. The source (web, mobile, ai, automation, server) comes from the request, never from the client's body.
- Every event and detail must be in `src/lib/server/usage/catalog.ts` (a unit test checks the routes). New events count only after the Workloop team's collector knows them too, so ask in the issue before adding one.
- Counts wait in memory, then in `usage_counters` / `usage_active_users`, and go out once a day from the scheduler. Statistics must never break the app: counting runs after the response or in try/catch, and nothing is deleted until the collector confirms. See [usage-statistics.md](usage-statistics.md).

## AI connection (MCP)

- `/api/mcp` (src/app/api/mcp/route.ts) is a stateless MCP server over Streamable HTTP. A personal access token (`wl_pat_…`, hash only in `personal_access_tokens`) is checked in `src/lib/server/mcp-auth.ts`, which signs a 2-minute JWT for that person so row level security applies.
- Tools (`src/lib/server/mcp-tools.ts`) call the app's own route handlers in the same process. `route()` reads the token's auth from a WeakMap that only server code can fill, then enforces the token's scopes (GET = read, DELETE = delete, everything else = write) and the workspace read-only switch.
- `api_request` can reach every route in `src/lib/server/api-registry.ts`, generated by `node scripts/gen-api-registry.mjs` (a unit test fails when it's stale). The script's EXCLUDE list keeps sign-in, tokens, uploads and other secrets out. Run it after adding or removing an API route.

# End-to-end tests (Playwright)

Browser journeys from the spec's test plan, run against a running Workloop (`npm run dev` or `npm run start`) and the
local Supabase.

```bash
npm run test:e2e                       # whole suite
npx playwright test tests/e2e/board    # one file
npx playwright test -g "journey 7"     # one journey
E2E_A11Y=1 npm run test:e2e            # also run the accessibility checks that are parked as known bugs
```

## Browser

`tests/e2e/fixtures.ts` picks the browser:

- `CDP_URL` set → connect over CDP to that Chromium (`chromium.connectOverCDP`).
- otherwise, if a Chromium answers on `http://127.0.0.1:9222` → connect to it (the dev container runs one in Docker).
- otherwise → launch Playwright's own Chromium. In CI: `npx playwright install --with-deps chromium` first.
  `E2E_LAUNCH=1` forces this path.

Every test gets a fresh browser context (own cookies), 1440×900, light theme, `en-US`, UTC. A second user is opened
with the `newContext()` fixture. Files run one at a time (`workers: 1`): they share one browser and one database.

Other settings: `WORKLOOP_TEST_URL` (default `http://localhost:3000`). Supabase URL and service key come from
`.env.test`, like the API tests.

## Data

- Each file makes its own users with the Supabase admin client (`createUser()` in `fixtures.ts`, same shape as
  `tests/helpers/users.ts`) and signs in through the real `/sign-in` page. Sign-in is rate limited (5 per 15 min per
  IP), so `signIn()` clears the `signin:` and `mfa:` counters in `rate_limit_hits` first.
- Each test creates its own project with a random key (`uniqueKey()`); set-up that isn't under test (extra tickets,
  spaces, pages) goes through the API with the page's own session (`api(page)`).
- Nothing depends on the demo data. Test rows are left in place (it's a dev database); emails end in
  `@test.workloop.dev`.
- `global-setup.ts` makes sure an Owner exists, the workspace is onboarded and workspace-wide two-step sign-in is off.

## Helpers

- `signIn(page, user)`, `api(page)`, `createProjectViaApi`, `createItemViaApi`, `makePng()` — `fixtures.ts`
- `totp(secret)` — RFC 6238 codes for the two-step journey — `totp.ts`
- The once-a-day support banner and the Next.js dev-tools badge are hidden by an init script so they don't cover
  controls; console errors are collected with `watchConsole(page)`.
- Stable hooks added to the app: `data-testid="prop-<field>"` on ticket property rows, `data-testid="section-<title>"`
  on ticket sections (Sub-tasks, Links, …) and `data-testid="section-attachments"` on the attachments block.

## Journeys

| File | Covers |
| --- | --- |
| `auth.spec.ts` | 1. sign in (wrong / right password), sign out, signed-out redirect |
| `projects.spec.ts` | 2. New project dialog (key suggestion, Scrum) → board |
| `items.spec.ts` | 3. New ticket dialog, board + list, side sheet edits, sub-task, link, comment @mention → Inbox of the other user |
| `board.spec.ts` | 4. drag across columns and within a column (dnd-kit, real mouse steps); survives reload |
| `sprints.spec.ts` | 5. create sprint, move tickets in, start, finish one, complete → leftovers to backlog, burndown |
| `milestones.spec.ts` | 6. milestone with target date, assign + close ticket → 100% |
| `docs.spec.ts` | 7. space, nested pages, edit → Saved → reload, version history restore · 8. live docs in two browsers · 9. public link on/off |
| `guest.spec.ts` | 10. guest invite link for one project, guest sees only that project |
| `mfa.spec.ts` | 11. turn on two-step sign-in, sign in again with a TOTP code |
| `views-search.spec.ts` | 12. saved list view · command menu (Ctrl+K) opens a ticket by key |
| `media.spec.ts` | 13. attach a PNG, thumbnail, remove from the media library with a note → "Image removed: …" |
| `responsive.spec.ts` | 14. 375×812: sidebar sheet, board, full-screen ticket, no sideways page scroll |
| `theme-a11y.spec.ts` | 15. dark mode from the user menu on key screens, no console errors · axe accessibility smoke (light + dark) |
| `instant-navigation.spec.ts` | 16. with the server held back: a project tab, Settings and its menu switch at once and show a shimmer · ticket panel and settings tabs open without a server trip · shimmer stops with reduced motion |

## Known app bugs (tests marked `fixme` or tolerant)

- **Board/backlog/milestones don't refresh after ticket edits.** `useCreateItem` and `useUpdateItem`
  (`src/components/items/hooks.ts`) only touch `["items", …]` caches, not `["planning", …]`. A ticket made in the New
  ticket dialog, or moved to Done in the sheet, shows on the board only after its 15 s poll; the milestones list
  (no poll) only after its 15 s staleTime and a refetch. Journeys 3, 5 and 6 allow for this.
- **Stale data after a full reload.** Within 15 s of a change, a full page load can restore the old query result
  from the IndexedDB cache as if fresh: `/p/<key>/sprints` still showed a just-completed sprint as active, and a
  ticket still listed an image just removed in the media library. In-app navigation is fine (the in-memory query was
  invalidated). Journeys 5 and 13 navigate in-app; journey 6 reloads until the milestone catches up.
- **Opening a ticket writes an activity row.** Opening and closing the sheet without typing records "updated the
  description" (`before {}` → `after {}`) and bumps the version (`DescriptionEditor`, `item-detail.tsx`).
- **Nested `<button>` in the list table header**: the Select-all checkbox sits inside the sort button
  (`src/components/items/list-view.tsx`); React logs a DOM nesting error.
- **Accessibility (axe, serious/critical)** on main screens: breadcrumb items wrapped in `<span class="contents">`
  inside `<ol>` (`app-shell.tsx` Topbar → `list`/`listitem`); white initials on coloured avatar fallbacks fail
  contrast (`user-avatar.tsx`); nested interactive controls in backlog rows, the docs page tree and the list title
  cell; Tiptap editors without an accessible name (description and comment boxes, `rich-text-editor.tsx`); on
  Settings › Profile an icon-only select trigger without a name and the avatar file input without a label; muted
  "Labels" text in list cells fails contrast.

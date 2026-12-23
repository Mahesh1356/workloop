## What this changes

## How I tested it
CI runs every check on this pull request and reports one result, **All checks passed**.
Before you push, these are quick to run yourself:
- [ ] `npm run typecheck` and `npm run lint`
- [ ] `npm run test:unit`, and `npm run test:api` if you changed the API or the database (needs a local Supabase)
- [ ] `npm run test:e2e` if you changed a screen
- [ ] Checked the UI in light and dark mode, and at 375 px wide

## Database
- [ ] No migration, or a new migration that only adds (tables, nullable columns, indexes)

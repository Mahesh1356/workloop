# Open items and ideas (for review with Mahesh)

Written during the first build (Dec 22, 2026). Nothing here is built unless marked.

## Agreed, not built yet
- **AI connection (MCP)**: last item, after the rest is tested. One `/api/mcp` route, personal access tokens (hash only, revocable, last used), same permission checks as the app, admin on/off for workspace/team/person plus read-only mode, ticket images returned as short-lived private links.
- **Export and backups**: after the AI connection (whole workspace JSON, tickets CSV).
- **Email notifications** (Resend, company's own key, daily digest option): postponed.

## Found while building (small, worth doing)
- Trash: purge items, docs and projects 30 days after they were trashed (restore works; auto purge doesn't exist yet).
- Ticket screen: show linked docs (the API `GET /api/v1/docs?work_item_id=` is ready).
- Paste an image straight into a ticket description (attachments, drag and drop and docs paste already work).
- Ticket history shows "Someone" for GitHub actions; show "GitHub" instead.
- When history recording is off, permission changes (roles, invites, members) are not logged either. Suggest always logging those.
- GitHub webhook writes its own activity row directly, so it ignores the history switch.
- Sign-in page can't show the company logo (logos need a signed-in request today).

## Needs your accounts or a real deploy to test
- Vercel Deploy Button flow with the Supabase Marketplace integration (env names, migrations in `vercel-build`).
- Supabase Auth's own per-IP sign-in limits when every sign-in comes from Vercel's servers (spec risk).
- Browser push: needs VAPID keys (`npx web-push generate-vapid-keys`).
- Service worker (registers only in production builds).
- Update banner against a real published GitHub release (the repo is private now, so the check quietly finds nothing).
- Whether Vercel Hobby allows company use (check before the site says "free for your company").

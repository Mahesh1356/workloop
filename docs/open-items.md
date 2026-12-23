# Open items and ideas (for review with Mahesh)

Written during the first build (Dec 22, 2026). Nothing here is built unless marked.

## Agreed, not built yet
- **AI connection (MCP)**: last item, after the rest is tested. One `/api/mcp` route, personal access tokens (hash only, revocable, last used), same permission checks as the app, admin on/off for workspace/team/person plus read-only mode, ticket images returned as short-lived private links.
- **Export and backups**: after the AI connection (whole workspace JSON, tickets CSV).
- **Email notifications** (Resend, company's own key, daily digest option): postponed.

## Found while building (small, worth doing)
- Done (Dec 23): trash is emptied 30 days after trashing (daily Vercel Cron, plus a fallback when admins open trash).
- Done (Dec 23): ticket screen lists docs that mention it (mentions link automatically).
- Done (Dec 23): paste or drop images into a ticket description.
- Done (Dec 23): ticket history shows "GitHub" for GitHub actions.
- Done (Dec 23): permission changes are always logged, even with history off.
- Done (Dec 23): GitHub's activity rows follow the history switch.
- Done (Dec 23): sign-in page shows the company logo through a public route that serves only the saved logo.

## Needs your accounts or a real deploy to test
- Vercel Deploy Button flow with the Supabase Marketplace integration (env names, migrations in `vercel-build`).
- Supabase Auth's own per-IP sign-in limits when every sign-in comes from Vercel's servers (spec risk).
- Browser push: needs VAPID keys (`npx web-push generate-vapid-keys`).
- Service worker (registers only in production builds).
- Update banner against a real published GitHub release (the repo is private now, so the check quietly finds nothing).
- Whether Vercel Hobby allows company use (check before the site says "free for your company").

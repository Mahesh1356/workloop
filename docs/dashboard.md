# Dashboard and analytics

The **Dashboard** shows how projects are moving and where work piles up. Who sees whose numbers is set by roles: see [Analytics: who sees whose numbers](roles.md#analytics-who-sees-whose-numbers). Everyone sees their own numbers; nobody sees numbers from projects they can't open.

## Filters

One filter covers the whole dashboard: a date range plus any number of conditions.

- **Dates:** quick choices (last 7, 30 or 90 days, this or last month, this or last quarter, this year, last 12 months) or **Custom dates** with a calendar.
- **Add filter:** project, team, assignee, reporter, type, status, status group, priority, label, sprint, milestone or a project's custom field. Each condition can be **is**, **is not**, **is empty** or **is not empty**, with as many values as you like. Conditions all apply together.
- Types, statuses and labels are matched by name across projects, so "Status is In review" covers every project that has an In review status. **Me** stands for whoever is looking, **Active sprint** for each project's running sprint.
- **Saved:** name the current filter to use it again. Saved filters are private.
- The filter is kept in the page address, so a link opens the same view (each person still sees only what they're allowed to).

Filtering by a person or a team needs permission to see those people's numbers; otherwise the dashboard says so instead of showing anything.

For the AI connection and scripts: `POST /api/v1/analytics/query` with `{ "kind": "kpis" | "throughput" | "overdue" | "workload" | "health", "filter": { "range": {...}, "where": [...] } }`, `GET /api/v1/analytics/options` for the choices, and `/api/v1/analytics/filters` for saved filters.

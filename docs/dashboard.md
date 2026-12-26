# Dashboard and analytics

The **Dashboard** shows how projects are moving and where work piles up. Who sees whose numbers is set by roles: see [Analytics: who sees whose numbers](roles.md#analytics-who-sees-whose-numbers). Everyone sees their own numbers; nobody sees numbers from projects they can't open.

## Filters

One filter covers the whole dashboard: a date range plus any number of conditions.

- **Dates:** quick choices (last 7, 30 or 90 days, this or last month, this or last quarter, this year, last 12 months) or **Custom dates** with a calendar.
- **Add filter:** project, team, assignee, reporter, type, status, status group, priority, label, sprint, milestone or a project's custom field. Each condition can be **is**, **is not**, **is empty** or **is not empty**, with as many values as you like. Conditions all apply together.
- Types, statuses and labels are matched by name across projects, so "Status is In review" covers every project that has an In review status. **Me** stands for whoever is looking, **Active sprint** for each project's running sprint.
- **Saved:** name the current filter to use it again. Saved filters are private.
- The filter is saved with each dashboard (see below), so it's there next time.

Filtering by a person or a team needs permission to see those people's numbers; otherwise the dashboard says so instead of showing anything.

For the AI connection and scripts: `POST /api/v1/analytics/query` with `{ "kind": "kpis" | "throughput" | "overdue" | "workload" | "health", "filter": { "range": {...}, "where": [...] } }`, `GET /api/v1/analytics/options` for the choices, and `/api/v1/analytics/filters` for saved filters.

## Your own dashboards (WL-19)

Everyone whose role has **See the dashboard** arranges their own dashboard. Nobody else sees
it or changes it (sharing comes with WL-20).

- **Several dashboards.** The name at the top switches between them. From the same menu:
  New dashboard, Duplicate this one, Rename, Delete. Up to 20 per person. The page opens on
  the one you used last.
- **The first visit** makes "My dashboard" with every widget your role can see. If your role
  can't see other people's numbers, it starts with the filter *Assignee is me*, so the numbers
  are yours. You can remove that filter: project numbers then cover every project you can open.
- **Customise** turns on editing:
  - **Add widget** opens a side panel. The same widget can be added more than once, for
    example one Throughput per team.
  - Drag the handle to move a widget (or focus it and use the arrow keys).
  - **Size**: Small (1 of 4 columns), Medium (2), Large (3) or Full width (4). Charts start at
    Medium. Phones always show one column.
  - **Filter** gives a widget its own conditions, added to the dashboard's. Choose other dates
    to use them on that widget only. The widget shows its extra filter under its title.
  - **Remove** takes the widget off.
- **Saving** happens as you go: quick changes are grouped into one save. If the same dashboard
  was changed in another tab, the page shows the latest version and says so.

### Widgets and permissions

| Widget | Shows | Needs |
|---|---|---|
| Headline numbers | Done, new, open and time to done, with the change from the period before | See the dashboard |
| Project health | Milestone projections, or overdue share | See the dashboard |
| Throughput | Finished and created per week | See the dashboard |
| Overdue | Open tickets past their due date | See the dashboard |
| Workload | Open work and points per person | One of the people analytics permissions |

A widget your role can't see can't be added. If your role changes, a widget you can no longer
see stays in place and says "You don't have access to this widget", so you can remove it. The
numbers inside every widget are checked again by the database on each request.

The list of widgets is in `src/lib/shared/dashboard-widgets.ts`: add a kind there, a query kind
in `analytics_query`, and a body in `src/components/dashboard/custom-dashboard.tsx`.

### API

| Method | Path | Does |
|---|---|---|
| GET | `/api/v1/dashboards` | My dashboards and the one I last opened (makes the first one) |
| POST | `/api/v1/dashboards` | New dashboard `{ name, copy_from? }` |
| GET | `/api/v1/dashboards/{id}` | One of my dashboards |
| PATCH | `/api/v1/dashboards/{id}` | `{ version, name?, filter?, widgets? }`, 409 if the version is old |
| DELETE | `/api/v1/dashboards/{id}` | Delete it |
| PUT | `/api/v1/dashboards/current` | `{ id }`: open this one next time |

A widget is `{ id, kind, size: "s" | "m" | "l" | "xl", title?, filter?: { range?, where? } }`.

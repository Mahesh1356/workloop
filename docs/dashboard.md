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

Everyone whose role has **See the dashboard** arranges their own dashboard. Only they change
it; they can share it (see below).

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
| Cycle time | 50th, 85th and 95th percentile from first started to done, spread, slowest tickets, lead time | See the dashboard |
| Ageing work | Tickets in progress, oldest first, marked when older than 85% of finished work | See the dashboard |
| Cumulative flow | To do, in progress and done at the end of each day (each week past 120 days) | See the dashboard |
| Sprint report | Per sprint: committed, added, removed, done (with points) and carried over | See the dashboard |
| Breakdown | Open and done grouped by status, status group, priority, type, project, assignee, label, sprint, milestone or a custom field | See the dashboard; people you can't see are grouped as "Other people" |

A widget your role can't see can't be added. If your role changes, a widget you can no longer
see stays in place and says "You don't have access to this widget", so you can remove it. The
numbers inside every widget are checked again by the database on each request.

The list of widgets is in `src/lib/shared/dashboard-widgets.ts`: add a kind there, a query kind
in `analytics_query`, and a body in `src/components/dashboard/custom-dashboard.tsx`.

## Shared dashboards (WL-20)

**Share** (next to Customise) opens a side panel:

- **People**: anyone whose role can see the dashboard. Needs only See the dashboard.
- **Teams** and **Everyone in the workspace**: need the **Share dashboards** permission.
- **Default for new people** (admins, needs Everyone): people opening the dashboard for the
  first time get a copy of this one instead of the built-in widgets. Widgets their role can't
  see are left out of their copy.

People it's shared with find it under **Shared with you** in the dashboard menu. They see who
shared it, can change its filter for themselves (not saved) and can **Make a copy** to keep
their own version. Only the owner can change, share or delete it. Every widget shows the
viewer's own numbers: the same dashboard can show a manager their whole team and a member only
what their role allows. Deleting a dashboard removes it for everyone it was shared with.

## Export as CSV (WL-23)

**Export** at the top of a dashboard lists its widgets; pick one and its numbers download at once as a CSV file (for example `Overdue 2026-09-28 to 2026-12-26.csv`). The file uses the same filters as the screen: the dashboard's filter plus the widget's own, and its dates. It runs the same query as the widget, so project access and people permissions apply in the same way; lists that show a few rows on screen (overdue, ageing) give up to 200 in the file.

Each widget kind has plain column names (Key, Title, Status, Assignee, Days overdue…). Files open as-is in Excel, Numbers and Google Sheets (UTF-8), and text that a spreadsheet would treat as a formula is written as plain text.

Who can: people with **Export analytics** (and See the dashboard). Owner and Admin always have it; give it to others with a custom role in Settings › Roles. API: `POST /api/v1/analytics/export` with the same body as `/analytics/query` plus an optional `title` for the file name.

## Export tickets as CSV (WL-33)

**Export** in a project's **List** view downloads the tickets you see as a CSV file (for example `WL tickets 2026-12-26.csv`): the same filters, search and sort, and the same columns as on screen (Key, Type and Title always come first, Blocked last). Names are written out: status, the project's own priority name, assignee, labels, sprint and milestone. It reads the list API page by page, up to 5,000 tickets; if there are more, a note says so and a filter gets the rest.

On **My work**, the download button on each ticket list exports the tickets shown in that list, with its filters and search (Key, Project, Title, Status, Priority, Due date, Blocked, Created, Updated, Done on).

Anyone who can see the tickets can export them; it uses the same access as the screen. Files are UTF-8 and formula-safe, like the dashboard export.

## Flow widgets (WL-21)

New dashboards start with the usual five widgets; add these from **Add widget**.

- **Cycle time** counts from the first time a ticket entered an in-progress status to when it
  was done. Tickets that went straight to done are listed separately; lead time counts from
  creation. Percentiles are easier to plan with than averages: "85% of our work is done within
  9 days".
- **Ageing work** lists open in-progress tickets by how long ago they were started, and marks
  those already older than 85% of the finished work in the period.
- **Cumulative flow** stacks to do, in progress and done. Even bands mean steady flow; a
  widening in-progress band means more is started than finished.
- **Sprint report** shows the latest started sprints in view, or the sprints picked with a
  sprint filter. Committed means in the sprint when it started (a 15 minute grace for last
  changes), added means it joined later, removed means it left before the end, carried over
  means still open at the end (for a running sprint: not done yet).
- **Breakdown** groups open tickets and tickets done in the period by any field. Choose the
  field with **Group by** in Customise.

Status and sprint changes are kept in `work_item_events`, written by a trigger on every
ticket change, even with history switched off. Existing tickets were filled in from the
activity log when this update ran. Sprint moves weren't logged before, so for older sprints a
ticket counts from when it or the sprint was created.

## Person view for 1:1s (WL-14)

`/dashboard/people/<id>` (or `/dashboard/people/me`) shows one person's work over a range,
grouped by sprint, month or year. Open it with **1:1 view** on the dashboard, or by clicking a
name in Workload. There is no ranking and no comparison between people: the page says so,
and it only ever shows one person.

| Number | What counts |
| --- | --- |
| Finished | Moved into a done status while assigned to them (once per ticket in the range) |
| Reviewed | They moved someone else's ticket out of a review status (an in-progress status with "review" in its name) |
| Comments | Comments they wrote, and on how many tickets |
| Carried over | Still open and assigned to them when a sprint closed |
| Reopened | Moved from done back to not done while assigned to them; the count is every time it happened |
| Waited in review | Time their tickets sat in a review status |
| Blocked by others | Time their tickets were blocked ("blocks" link) by someone else's open ticket |

Anyone can open their own. Others follow the people-analytics permissions (WL-17); the
person picker lists only people you may see. The dashboard filter applies too.

`work_item_events` now also records assignee changes and who made each status change.
Existing tickets were filled in from the activity log where it had the change, otherwise
with today's assignee from when the ticket was created, so older months are approximate.

`POST /api/v1/analytics/person` with `{ user_id, group: "sprint" | "month" | "year", filter }`
(the range defaults to the last 12 months).

## Weekly summary email (WL-22)

On Mondays from 07:00 UTC, people whose role has **dashboard.view** and a people-analytics
permission get an email with last week's numbers (done, new, open, overdue, average days from
start to done), projects that are slipping or at risk, and the five oldest overdue tickets.

- The numbers are worked out as that person, with the same rules as their dashboard, so it
  never shows more than they may see. If nothing is in view, no email is sent that week.
- It goes through the workspace's email connection (Settings → Email), from the scheduler
  that already runs every 2 minutes (`/api/v1/cron/notifications`). Without an email
  connection nothing is sent.
- `weekly_emails` keeps one row per person per week, so it goes out once. Passing problems
  are retried (1, 5, 30 minutes, 2 hours); a broken connection pauses it without using up a
  try; a refused address gives up for that week.
- Each person can turn it off under Settings → Notifications → Email ("Weekly summary"), or
  with the email's unsubscribe link, which stops all Workloop emails.

## Project overview and tab order, arranged by each person

The project overview is made of widgets too. **Customise** on the overview moves, resizes and
removes its cards (ticket counts, active sprint, tickets by status, milestones, project
workload, activity), and **Add widget** adds dashboard charts that show only this project
(headline numbers, throughput, overdue, cycle time, ageing, cumulative flow, sprint report,
breakdown; these need dashboard access). Cross-project widgets (project health, people
workload) aren't offered there, and the overview cards can't go on a dashboard.

The project tabs can be dragged into another order (or focus a tab, press Space, use the
arrow keys, Space again). Tabs added in a later version slot in after their usual neighbour.

Both are each person's own and the same on every project, saved in `ui_layouts`
(`GET/PATCH /api/v1/me/layout`, `null` = the standard one). **Reset** and **Reset tab order**
in Customise go back to the standard ones. On a kanban project the Active sprint card is
hidden and kept in place for scrum projects.

## My work, arranged by each person

My work is built from widgets too. **Customise** moves, resizes and removes its cards, and
**Add widget** adds more:

| Card | Shows |
|---|---|
| Due counts | Overdue, due today, due in the next 7 days and later, for tickets assigned to me |
| Ticket list | A list with its own settings: which tickets (assigned to me, reported by me, watching), search, filters (due, priority, status, project, blocked only, also tickets done in the last 7 or 30 days), group (due date, project, status, priority, none) and sort (due date, priority, last updated, newest). Add several, for example "Assigned to me" next to "Watching". |
| Notifications | The newest notices, with a link to the Inbox |
| Coming up | The next two weeks as a calendar, with my tickets on their due dates |
| Your sprints | Running sprints that have my tickets, with days left and how many of mine are done |
| Your week | How many I finished in the last 7 days, with a link to my 1:1 view |

Charts from the dashboard can be added too (throughput, cycle time, ageing, cumulative flow,
breakdown), showing only tickets assigned to me. Every list's settings are saved with the
card, so they're still there after a reload or on another computer. The layout is each
person's own, saved in `ui_layouts.my_work` through `GET/PATCH /api/v1/me/layout`; **Reset**
goes back to the standard layout.

`GET /api/v1/my-work` takes `scope` (`assigned`, `reported`, `watching`; default `assigned`)
and `done_days` (`0`, `7`, `30`; default `0`, open only), and answers `{ items, sprints }`.
Only the default list (assigned, open only) carries an `ETag`.

### API

| Method | Path | Does |
|---|---|---|
| GET | `/api/v1/dashboards` | My dashboards (with who they're shared with), dashboards shared with me, and the one I last opened (makes the first one) |
| POST | `/api/v1/dashboards` | New dashboard `{ name, copy_from? }` |
| GET | `/api/v1/dashboards/{id}` | One of my dashboards |
| PATCH | `/api/v1/dashboards/{id}` | `{ version, name?, filter?, widgets? }`, 409 if the version is old |
| DELETE | `/api/v1/dashboards/{id}` | Delete it |
| PUT | `/api/v1/dashboards/current` | `{ id }`: open this one next time |
| PUT | `/api/v1/dashboards/{id}/shares` | `{ everyone, teams: [ids], people: [ids] }`, replaces the list (owner only) |
| PUT | `/api/v1/dashboards/default` | `{ id \| null }`: the dashboard new people start from (admins) |

A widget is `{ id, kind, size: "s" | "m" | "l" | "xl", title?, group?, filter?: { range?, where? } }`.
Flow numbers come from `POST /api/v1/analytics/query` with kind `cycle_time`, `ageing`, `cfd`, `sprints` or `breakdown` (with `group`).

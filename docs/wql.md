# WQL: Workloop Query Language

WQL finds exactly the tickets you want with one line of text, like Jira's JQL. It also finds docs and forms.

```
assignee = me() AND statusCategory != Done ORDER BY priority DESC
```

## Where you can use it

- **Advanced search** (left menu): one query across every project you can see, or docs and forms. The query is kept in the address, so you can share the link.
- **A project's List**: switch **Basic | WQL** on the left of the filter bar. Switching to WQL turns the filters you had picked into a query. **Go back to filter** returns to the filter buttons. **Views** saves the query with the list.
- **WQL query card** on My work and dashboards: choose **Customise**, add **WQL query**, then edit its query with the code button.
- **Ctrl/Cmd + K**: type words and choose **Search everywhere**. It searches titles, descriptions and comments of tickets, and docs and forms.
- **AI connection**: the `query` tool runs WQL as you.

The query box shows fields in blue, suggests fields, values (statuses, people, labels, sprints…) and functions while you type (Ctrl + Space opens the list), and puts a red wavy line under a mistake with a short note saying what to fix. Press **Enter** or the search button to run it. Use the expand button for long queries.

## How a query reads

`field operator value`, joined with `AND`, `OR`, `NOT` and brackets, then an optional `ORDER BY`.

- Put values with spaces in quotes: `status = "In review"`.
- Words like `AND`, `in`, `empty` don't care about capitals. Names don't either.
- `ORDER BY created DESC, priority` sorts; without it, newest change comes first.

## Operators

| Operator | Meaning |
| --- | --- |
| `=` `!=` | is / is not |
| `>` `>=` `<` `<=` | after / before (dates), more / less (numbers, priority levels, ticket keys) |
| `in (a, b)` `not in (a, b)` | any of / none of |
| `~` `!~` | contains words / doesn't |
| `is empty` `is not empty` | has no value / has one |

## Ticket fields

| Field | Example |
| --- | --- |
| `project` | `project = WL`, `project in (WL, "Mobile app")` |
| `key` (`issue`) | `key = WL-12`, `key >= WL-100` |
| `status` | `status = "In review"` |
| `statusCategory` | `statusCategory != Done` (To do, In progress, Done) |
| `type` | `type = Bug` |
| `priority` | `priority >= High`, or a project's own name: `priority = "P0 Blocker"` |
| `assignee`, `reporter`, `watcher` | `assignee = me()`, `assignee in ("Priya Raman", sam@example.com)`, `assignee is empty` |
| `labels` | `labels in (bug, crash)`, `labels is empty` |
| `component` | `component = Payments`, `component is empty` |
| `sprint` | `sprint in openSprints()`, `sprint = "Sprint 12"` |
| `milestone` | `milestone = "v2.0"` |
| `parent` (`epic`) | `parent = WL-5` |
| `form` | `form = "Report a bug"`, `form is not empty` |
| `due`, `start` | `due < now()`, `due <= endOfWeek()`, `due = 2026-12-31` |
| `created`, `updated`, `resolved` | `created >= -8w`, `updated >= startOfDay()`, `resolved >= startOfMonth()` |
| `points`, `hours` | `points >= 5` |
| `blocked` | `blocked = true` |
| `text` | `text ~ "login"`: title, description and comments |
| `title`, `description`, `comment` | `comment ~ "customer"` |
| `"Custom field"` | a custom field by its name in quotes: `"Customer" = Acme`, `"Platforms" in (iOS, Web)` |

## Docs and forms

Start with `kind = doc` or `kind = form`:

- Docs: `space`, `title`, `text`, `creator`, `editor`, `created`, `updated`. Example: `kind = doc AND space = Engineering AND text ~ "release"`.
- Forms: `title`, `text` (title, description and questions), `state` (draft, live), `access`, `creator`, `created`, `updated`. Example: `kind = form AND state = live`.

## Functions and dates

| Function | Means |
| --- | --- |
| `me()` | you |
| `myTeams()` | everyone in your teams; `myTeams("Mobile")` for one team |
| `now()` | right now; add or take away time: `now() - 7d`, `now() + 2w` |
| `startOfDay()` `endOfDay()` | today |
| `startOfWeek()` `endOfWeek()` | Monday to Sunday this week |
| `startOfMonth()` `endOfMonth()`, `startOfYear()` `endOfYear()` | this month, this year |
| `openSprints()` `closedSprints()` `futureSprints()` | running, finished and planned sprints |

`-7d`, `-4w`, `-12h` mean that long ago. A plain date is `2026-12-31`. Dates use your own time zone (Settings › Profile).

## Access

A query only ever finds what you can see: private projects you're not in, doc spaces you can't open and forms not shared with you never match.

## For developers

- `GET /api/v1/wql?q=&limit=&offset=` returns `{ kind, items, total }` (tickets also get `statuses` and `projects`). A mistake returns 400 with `error.details.start` and `end`, the place of the wrong word.
- `GET /api/v1/projects/{key}/items?wql=` adds a WQL filter to a project's list (tickets only).
- `GET /api/v1/wql/values` lists names for suggestions.
- Parser, checks and suggestions: `src/lib/shared/wql/`. The server turns a query into one PostgREST filter that runs with the person's own access (`src/lib/server/wql.ts`), so no raw SQL is built.

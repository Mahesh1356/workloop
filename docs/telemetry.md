# Privacy & telemetry

Workloop can share anonymous usage statistics so the maintainers can see how
self-hosted installs are used and which features matter. **It is on by default** (maintainer decision, 30 Dec 2026); an admin can turn it off in **Settings → Privacy & telemetry**
("Send anonymous analytics to the Workloop team").

## What is sent

One summary a day, sent by the existing 2-minute scheduler with retry:

```json
{
  "installation_id": "random-id",
  "day": "2026-12-29",
  "version": "0.3.7",
  "deployment": "vercel",
  "member_count": 60,
  "features": {
    "board_views": 120,
    "tickets_created": 45,
    "sprints_created": 3,
    "docs_created": 2,
    "forms_created": 0,
    "dashboards_created": 1,
    "widgets_created": 6,
    "mcp_requests": 85,
    "integrations_on": 2,
    "errors": 0
  }
}
```

Counts only, kept locally and sent once a day over HTTPS. Never single clicks
as they happen.

Two counts need a note:

- `widgets_created` counts the widgets on dashboards created that day
  (widgets are stored as a list on each dashboard, with no per-widget
  timestamp), so widgets added later to an older dashboard are not captured.
- `errors` is a count of server errors (HTTP 5xx from the API) for that day,
  counted locally when they happen. Only the number is kept — never the error
  message, stack trace, request, or who hit it. Client errors (4xx) and
  "not configured yet" responses are not counted.

## What is never sent

- Ticket titles, descriptions, comments, docs or form answers
- AI prompts or AI responses
- Names, emails or other personal details
- Keys, tokens or passwords
- Error messages containing names or text

The payload is built from an allowlist in code, and the collector validates
with the same allowlist before storing, so extra fields cannot slip through.

## Honest limits

The install ID is random and not linked to a company or person, but it is
stable over time, so reports from one install can be linked to each other.
For that reason we do not claim this is "fully anonymous" in a legal sense.
Opted-in installs are also a subset of all installs, so adoption numbers are
a sample, not a census.

## Where it goes and retention

Summaries go **only to the Workloop team** — they are not shared with or sold
to anyone else. The collector is Workloop-team infrastructure, not part of a
normal self-hosted install: the team runs it on a **separate server with its
own separate database**, and ordinary installs only ever *send* to it.

- Collector route (team server): `POST /api/v1/telemetry/collect` — accepts
  exactly the payload above, re-validates it against the same allowlist
  (extra fields dropped, malformed payloads refused), stores one row per
  install per day with the country derived from the request by the platform.
- Dashboard route (team server, admins only):
  `GET /api/v1/telemetry/dashboard` — installs, members, countries, versions
  and feature-adoption % over the last 30 days.
- The collect route returns 404 and the dashboard returns no data unless
  `WORKLOOP_TELEMETRY_COLLECTOR=1` is set, which
  must only be set on the team's collector server (pointed at its separate
  database via its own Supabase env vars) — never on a normal install.
- Installs send to `WORKLOOP_TELEMETRY_URL` if set, otherwise the team's
  collector. Rows are kept for trend reporting (exact retention period still
  to be decided by the team); turning telemetry off stops future sends.

## Turning it off

- In the app: **Settings → Privacy & telemetry** (admins only).
- Completely, regardless of the setting: set `WORKLOOP_TELEMETRY_DISABLED=1`
  in the server environment. Nothing is counted or sent while it is set.

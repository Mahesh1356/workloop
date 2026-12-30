# Privacy & telemetry

Workloop can share anonymous usage statistics so the maintainers can see how
self-hosted installs are used and which features matter. **It is off by
default.** An admin turns it on in **Settings → Privacy & telemetry**
("Share anonymous usage statistics"), where the exact payload is previewed
before anything is sent.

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

By default summaries go to the project's collector
(`https://workloop-two.vercel.app/api/v1/telemetry/collect`), stored in its
Supabase database as one row per install per day, with the country derived
from the request by the platform. Rows are kept for trend reporting; turning
telemetry off stops future sends. Self-hosters can run their own collector by
setting `WORKLOOP_TELEMETRY_COLLECTOR=1` on one install and pointing others at
it with `WORKLOOP_TELEMETRY_URL`.

## Turning it off

- In the app: **Settings → Privacy & telemetry** (admins only).
- Completely, regardless of the setting: set `WORKLOOP_TELEMETRY_DISABLED=1`
  in the server environment. Nothing is counted or sent while it is set.

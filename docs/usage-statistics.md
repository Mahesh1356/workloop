# Usage statistics

Workloop can share **anonymous usage statistics** with the Workloop team, so we can see
which features people use on the web, on the phone app and through AI, and decide what to
improve. It is **on by default**. An admin can turn it off for the whole workspace in
**Settings → Privacy** ("Share anonymous usage statistics"). Turning it off stops all
counting and sending at once and deletes every count still waiting to be sent.

## What is sent

Once a day, the server sends one report for the day before to
`https://telemetry.seozial.com/workloop` (the Workloop team's collector):

- **Daily counts** of actions, each marked with who did it: `web`, `mobile` (the phone app),
  `ai` (an AI app through the AI connection), `automation` (forms, portal, GitHub, Bitbucket)
  or `server`. For example: the board was opened 40 times on the web; 12 tickets were
  created by AI; 9 tickets were finished by people that AI had created.
- **Which pages** were opened most, and time in the app in 5-minute blocks.
- **A snapshot of numbers**: how many members, and how many were active that day, that week
  and that month (per web, mobile and AI). Sizes such as tickets, docs or storage are sent
  as ranges ("201 to 1,000 tickets"), not exact numbers.
- **How long ago the workspace was set up**, as a range (under a month, 1–3 months, 3–6
  months, 6–12 months, over a year).
- **Setup**: which integrations are on (Slack, GitHub, email...), whether an AI app is
  connected, the Workloop version, how it is hosted (Vercel, Docker, other) and the
  Node.js major version.
- **Speed and health**: page load and API answer times as ranges, and how many server
  errors happened (the number only).

The full list of allowed counts is fixed in code (`src/lib/server/usage/catalog.ts`), and
the team's collector refuses anything outside it. **Settings → Privacy → See what is sent**
shows today's report exactly as it would be sent.

## How reports are signed

The first time it sends, the install asks the collector for its own key
(`POST https://telemetry.seozial.com/workloop/v1/register` with only its random installation id).
The installation id is made from `WORKLOOP_SECRET` and the Supabase project address with a
one-way hash, so nothing is stored for it and it reveals neither. A staging copy with its own
Supabase project gets its own id.
The key is stored encrypted with `WORKLOOP_SECRET` in `workspace_settings.usage_stats_key`.
Each daily report then carries the time and an HMAC-SHA256 signature of time and body, so no one
else can send or change reports in this install's name. If the key is lost or refused, the
install registers again and gets the same key back. Nothing to set up.

## What is never sent

- Ticket, doc and comment text, form answers, titles or names of anything
- Names, emails or ids of people, projects, tickets or docs
- AI prompts or answers, and error messages
- Your server's address or IP address

The install is identified by a random-looking id made from `WORKLOOP_SECRET`. It cannot
be turned back into the secret and is not linked to a company, but it stays the same over
time, so one install's reports can be linked to each other.

## Copies that never send

Nothing is sent, whatever the switch says, when:

- `DO_NOT_TRACK=1` is set (use it for staging copies and CI), or
- the build is a test build (`WORKLOOP_E2E=1`, as in Workloop's own CI).

Counting still happens there, so Settings → Privacy shows the same preview.

## Storage on your server

Two small tables, both cleaned automatically:

- `usage_counters`: the counts waiting to be sent. A day's rows are deleted only after the
  team's collector confirms it got them. If sending fails, they stay and are sent later
  (oldest first). Counts older than 7 days are dropped, because they can no longer be sent.
- `usage_active_users`: one row per person per source (web, mobile, AI) with the days they
  were active as a bit pattern. It never grows and never leaves your server; only the totals
  are sent.

Counting happens in memory and is written in one batch about every 30 seconds, so it adds
no work to normal requests. A failed write or send never breaks the app; it is retried.

## Tickets: who created them

Tickets record how they were created (`created_via`: `web`, `mobile`, `ai` or
`automation`). That lets the statistics separate "created by AI, finished by a person" from
other work.

## For contributors: watching counts live

`npm run usage:show` prints what this install has counted and not sent yet, plus today's active
people per source; add `-- --watch` to print it again every 10 seconds. Counts arrive in two steps:
the browser sends once a minute (or at once when you switch tabs), and the server writes about every
30 seconds, so a click shows up within about 90 seconds. Settings → Privacy → **See what is sent**
shows the same counts as the report they will become.

## For contributors: sending a report by hand

`npm run usage:send-now` sends the pending report straight away instead of waiting for the
daily run (it refuses to run with `NODE_ENV=production`). In development you can point it at a
collector on your own machine with `WORKLOOP_USAGE_COLLECTOR_URL=http://localhost:<port>/workloop`;
only `localhost` addresses are accepted, and production builds ignore the setting.

A day is sent once. The collector replaces a day's report when it gets it again, so the app never
re-sends a day it already sent; counts that land on such a day (a write racing midnight) move onto
today and go out with the next report.

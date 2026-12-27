# Time tracking (WL-24)

Automatic: nobody logs time by hand. Workloop works out how long a ticket was worked on from its status history.

## How it's counted

- Every stretch the ticket spent in an **in progress** status counts (In progress, In review, and any custom status in the "in progress" group). If it went back and forth, each stretch counts.
- Only **working hours** count: 9:00–17:00, Monday to Friday, in the **assignee's time zone** (their profile setting; UTC if there's no assignee or no time zone). Nights and weekends never count.
- Days the assignee marked as **time off** (Workload) are skipped.
- A working day is 8 hours, so times read like "1d 4h".

| In progress | Counted |
|---|---|
| Fri 16:00 → Mon 10:00 | 1h + 1h = 2h |
| Tue 11:00 → Tue 15:30 | 4h 30m |
| Wed 20:00 → Thu 08:00 | 0 |

It shows how long the ticket was in progress, not how long a person actually worked on it. Someone with three tickets in progress at once has the full time on each.

## On a ticket

The ticket panel has a **Time tracking** section under Development:

- A bar against the **Hours** estimate: blue while there's room, yellow at 80% or more, red once over.
- "1d 2h in progress · 6h left · of 2d estimate". Without an estimate, only the time shows.
- When it started, when it was done, and the time zone used. While the ticket is in progress it says **Counting** and refreshes every minute.
- A ticket never moved to In progress says so.

Anyone who can see the ticket sees its time.

## API and database

- `GET /api/v1/items/:id/work-time` → `{ minutes, started_at, done_at, in_progress, time_zone, estimate_hours }`.
- `public.item_work_time(p_item)` reads `work_item_events` (status changes are already recorded there); `app.working_minutes(from, to, time_zone, user)` counts working minutes between two times. Migration `20261228130000_work_time.sql`.

# Time tracking (WL-24)

Basic time tracking, like Jira's: log how long you worked on a ticket and compare it with the estimate.

## On a ticket

The ticket panel has a **Time tracking** section under Development:

- A bar compares time logged with the ticket's **Hours** estimate (the original estimate). Blue while there's room, yellow at 80% or more, red once over.
- "1d 2h logged · 6h left · of 2d estimate". Time left is the estimate minus time logged; without an estimate, only time logged shows.
- **Log time** opens a small box: time spent, the date (today by default, no future dates) and an optional note.
- "N logs" opens a side panel with time per person and every log by day. You change or remove your own logs there.

## Writing time

`1w 2d 3h 30m`, `1.5h`, `90m`, or a plain number for hours. A day is 8 hours and a week 5 days (Jira's defaults). One log is at most 30 working days (14,400 minutes).

## Who can

- Anyone who can see the ticket sees its logs.
- Project admins and members log time. Viewers can't.
- You change and remove your own logs; project admins can fix or remove anyone's.

Story points stay separate; time tracking uses the Hours estimate.

## API

- `GET /api/v1/items/:id/worklogs`: `{ items, total_minutes, estimate_hours, by_person }`.
- `POST /api/v1/items/:id/worklogs`: `{ minutes, spent_on?, note? }`.
- `PATCH /api/v1/worklogs/:id`: `{ version, minutes?, spent_on?, note? }` (versioned; 409 if someone saved first).
- `DELETE /api/v1/worklogs/:id`.

Table: `public.work_logs` (migration `20261228120000_work_logs.sql`).

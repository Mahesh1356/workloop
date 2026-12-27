# Combined boards

A combined board shows tickets from several projects on one board, like Jira's cross-project
boards. Use one for a team that works across projects, or for a manager who wants one view.

## Make one

- On a project's **Board**, press **Combined board**. That project is already picked; tick the
  others.
- In **Advanced search**, run a ticket query and press **Save as board**.
- In the **Boards** section of the left menu, press **+**, or press **New board** on the Boards page.

A board is a name plus a WQL query (see [WQL](wql.md)). Picking projects writes
`project IN (WEB, APP)` for you; you can write any ticket query instead, such as
`project IN (WEB, APP) AND assignee IN membersOf(Design)`. Empty means every ticket you can see.
A board shows up to 500 tickets.

Boards are listed in their own **Boards** section of the left menu, like projects: each row shows
the board's name and the icons of the projects its query names (hover them to see the keys).
Starred boards come first, then A to Z; after five, **Show more** opens the Boards page, which has
a list and a card view and a search that also matches project keys. **Show it under** sets the
board's home project, shown on the Boards page and used by that project's board.

## Columns

By default the columns are **To do**, **In progress** and **Done**: each ticket goes by its
status's type, so any mix of projects works.

**Board settings → Columns → My own columns** lets you group status names from any project, for
example "In review" and "QA" in one **Review** column. A status sits in one column. Statuses no
column takes are listed there, and their tickets are hidden until you add them.

## Cards and moving

Each card shows its project and **its own status** (in that project's colour). Columns are never
split by status.

- **Drag** a card to a column: it gets the first status of its own project that fits that column
  (by position). The hint on the card says which. If the project has no such status, the drop is
  refused.
- **Click the status** on a card to pick any status of that ticket's project.

Moves go through the normal ticket move, so project permissions apply.

## Rows, filters, sharing

- **Rows**: none, by project, or by assignee (Board settings → Board).
- **Filters**: search, people, type, priority, label, only blocked, from forms. Types and labels
  match by name across projects.
- **Sharing**: private until you share it with people, teams or everyone (Board settings →
  Sharing). They see it read-only and only the tickets they may see. Only you change it.

## API

`GET/POST /api/v1/boards`, `GET/PATCH/DELETE /api/v1/boards/{id}` and
`PUT /api/v1/boards/{id}/shares`. Stars use `PUT /api/v1/me/shortcuts` with `kind: "board"`.

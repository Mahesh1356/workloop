# Changelog

All notable changes to Workloop are listed here. Versions follow [Semantic Versioning](https://semver.org/).
Release notes on GitHub are what the in-app update banner shows; a release whose notes contain a "Security" heading (or "[security]" in the title) is shown as a security fix.

## [Unreleased]

### Added

- Automations (WL-32): each project has an **Automations** tab with flows built on a visual canvas: a trigger (ticket created or changed, status changed, assigned, comment, form submitted, due soon, overdue, not changed for a while, all sub-tasks done, pull request activity, sprint started or completed, a schedule, an incoming webhook, or by hand from a ticket's **More actions**), then conditions, actions, approvals and waits. **Test** shows what a flow would do without changing anything. Flows start switched off. Changes show in history as **Workloop · flow name**. See [docs/automations.md](docs/automations.md).
- A templates gallery of ready-made flows teams copy into their project, and **Save as template** for their own.
- Loop protection: a flow that would start itself again on the same ticket stops for that run only, and project admins get a notice. Flows running more than 100 times an hour keep running and admins hear about it. Failed steps are retried, and every run has a step-by-step log, kept 30 days by default.
- A **Manage automations** permission for project roles (Project admin has it; Developer doesn't), and **Settings › Automations** for admins: pause all flows, **Let AI turn flows on** (off by default) and how long run logs are kept.
- Due date reminders: a personal switch in **Settings › Notifications**, and a project template.
- Approvals: a flow can wait for a person's yes or no, shown on the ticket and in their notifications.
- WQL charts: the **WQL chart** widget groups the tickets a query finds by status, priority, type, project, assignee, label, sprint, milestone or week, as a bar chart, donut, line, table or one number, counting tickets, story points or hours. Eight ready-made charts are in **Add widget**.
- AI connection tools to build, change, test and switch flows, read run logs, use templates, check WQL queries, count tickets by a field and add or change dashboard widgets, as the person. Dashboards refresh by themselves when they're changed elsewhere.
- **Ask AI**: a button on every page that opens Claude or ChatGPT in a new tab with a ready prompt for the page you're on.
- Personal access tokens now also work with the REST API (`/api/v1`) for scripts, n8n, Make and Zapier, with the same permissions and switches as the AI connection.
- Chat and webhook channels can follow **Ticket changed (any field)** and **Ticket deleted**, and webhook bodies carry more ticket fields (id, type, labels, dates, points, sprint, parent, reporter).

- The flow builder has undo and redo (the toolbar buttons, or Ctrl/⌘+Z and Ctrl/⌘+Shift+Z). History lasts while the page is open, across saves.
- Dashboards, the project overview and My work are a free grid that packs cards like photos. Every card is as tall as its content, so nothing is cut off, and a card beside a taller one stretches so there are no holes. Existing dashboards keep their order and widths. In **Customise**, drag a card by its handle, pull its side to change the width, or pull its bottom edge to fix the height; **Reset layout** goes back to the start. Phones show one column, and medium screens the two-column widths. AI tools can set a card's place and width (and a fixed height), and put new cards in the first free gap.
- Lists and tables on dashboards, the project overview and My work show as many whole rows as fit the card, never a half-cut row: make a card taller in Customise, or let it line up beside a taller card, and more rows show, with Show all for the rest. On its own each card shows as many rows as before. This covers Overdue, Workload, Ageing work, Breakdown, Project health, WQL lists and tables, Recent activity, Milestones, project Workload, Notifications and your ticket lists.
- Notifications from a flow are clearer. Each one is signed "Workloop · flow name" with a lightning icon, one run's changes to the same ticket come as one notice ("assigned you and changed the status of WEB-11"), a flow's message shows its own text under the ticket, and an assignment made by a flow no longer arrives twice.
- Actions always show that they're working. A thin line moves along the top of the window while any change is being saved, and buttons that had no spinner now show one and can't be pressed twice: New form in the menu, Use this version and Discard on a flow's draft, Retry and Cancel on a run, Unlink on a linked branch or pull request, Create label, and removing time off. Menu actions that close right away (delete or duplicate a flow, save as a template, new webhook address, pause all flows, delete a dashboard, add a sub-page, discard or trash a form, new signing secret, reactivate or deactivate a person, unlink a file, sign out) show a "working on it" message when they're slow. Autosaves and layout saves stay quiet.
- A WQL search that names a project (project = X) no longer fails in a workspace with many projects.
- Settings blocks and setting rows have coloured icons too: Security, Privacy, General, Profile, Notifications, AI connection, People, Automations, About, a project's Settings and a form's sharing and ticket settings.
- A new look for Integrations: apps grouped by kind, each with a soft coloured tile behind its logo, a clear Connected pill and the setup button in the card's footer. The same cards show on Settings › AI connection, Chat apps and Email. Every settings page now has its own coloured icon next to its title, and the links on Settings › About have coloured icons.
- Every switch shows a small spinner in its knob while its change saves, and every button that's saving shows a spinner and can't be pressed twice. The line along the top stays too.
- Boards open straight away with loading shimmers, and so do Search and the Automations pages.
- Board columns share the board's width equally, between 300 and 480 px each; when they don't fit at 300 px the board scrolls sideways. The combined board does the same.
- The flow templates gallery no longer crashes when a template arrives without its list of steps (from an older server or an old saved template).
- New flows, copies of a flow and flows made from a template open in the builder straight away, and the New flow button keeps spinning until they do.
- **Import a template** into a flow that's already open (its **…** menu, or **Start from a template** on an empty canvas). When the flow has steps, choose to replace them or add the template's steps after the last one; nothing is saved until you press Save, and Undo takes it back.
- Step cards in the flow builder show what each step does inside the card, under its name, in a wider card with a plain border and no shadow.
- The server no longer reads the signed-in person's two-step setting from the session cookie (which Supabase warned about on every request); it asks the database, alongside the profile, so it adds no wait.
- Links people copy or share use the workspace's site address (a custom domain, when there is one) instead of the address the page happens to be open on: ticket and doc links, form links, a flow's incoming webhook address, the AI connection address, the Ask AI prompt and recovery codes. Invites, emails, notifications, chat apps and GitHub or Bitbucket webhook addresses already did. Settings › General explains what to update after a change of address.
- A new look for the flow templates gallery: search, groups to pick from, and a card for each template with its own coloured icon, what starts it and its steps. The run log shows each run with a coloured status and its steps as a timeline with each step's icon.
- Personal due date reminders are off until a person turns them on in Settings › Notifications. Before, they went to everyone who had never touched the switch.
- A WQL filter by priority, status, type, label, sprint or milestone on a project's ticket list (and inside flows) no longer fails in a workspace with many projects.
- The Throughput chart's numbers on the left are no longer cut off.
- The AI connection section in your profile no longer shows an empty strip at the bottom.
- Dashboard widgets **Compare** (two queries side by side) and **Table** (pick columns, sort), and more graph types: columns, stacked columns, area and pie.

### Changed

- Notification settings have switches for due date reminders, approvals and automation notices.

## [0.4.2] - 2027-01-01

### Changed

- The AI connection finds actions step by step: first the groups (tickets, docs, sprints and so on), then one group's actions, then one action's inputs. A lookup now costs AI apps about 80% fewer tokens than loading every action at once. It also explains how to write formatted docs pages, ticket descriptions and comments (bold, code, links, tables) by saving Tiptap content.
- Board columns, on project boards and combined boards, are at most 300px wide on every screen, so they no longer stretch across wide screens.
- The Forms page keeps trashed forms in their own **Trash** section below the others, closed until you open it. Each one shows the date it will be deleted for good, next to **Restore** (WL-146).

### Fixed

- In the left menu's Forms list, the response count and the star no longer cover each other, and starred forms show their response count too (WL-145).
- The left menu scrolls when it's collapsed to icons, so icons below the bottom of a short window can be reached (WL-147).
- Forms are now deleted for good 30 days after they were moved to the trash, with their responses and uploaded files, like tickets, docs and projects. Before, they were kept forever. Tickets made from them stay (WL-146). Forms that have already been in the trash longer than 30 days are deleted soon after this update; restore any you want to keep first.

## [0.4.1] - 2026-12-31

### Added

- Combined boards (WL-26): one board for tickets from several projects. Make one from a project's board, from Advanced search (**Save as board**) or from **Boards**. Columns are To do / In progress / Done, or your own columns grouping status names. Each card shows its project and its own status; dropping a card sets the first matching status in the ticket's own project, and clicking the status lets you pick any. Rows by project or assignee, quick filters, stars, and sharing with people, teams or everyone. Boards have their own section in the left menu, and the Boards page has list and card views. See [docs/combined-boards.md](docs/combined-boards.md).
- Recovery codes for a forgotten password (WL-74): in **Settings › Profile › Recovery codes**, anyone can make 10 one-time codes to copy, download or print. **Forgot password?** on the sign-in page lets you set a new password with one, with no email or admin needed, and signs you out everywhere else. Saving codes is required: new accounts get them right after setup or accepting an invite, and existing accounts are asked to make them (with their password) before they continue. The page also links a step-by-step guide for resetting a password in Supabase when nothing else works.

### Changed

- Light is the default theme everywhere for new visitors, and the browser bar on phones matches the theme you see instead of your device setting (WL-149). Dark, or System to follow your device, applies once you pick it.
- The sign-in page's "ask for a new invite link" hint, which didn't work for existing accounts, is now a **Forgot password?** link.
- Settings › Profile: AI apps are cards that open their setup in a side panel, the same as in Settings › AI connection. A token you just made fills in the steps.

## [0.4.0] - 2026-12-31

### Added

- Anonymous usage statistics (WL-55): once a day, Workloop shares counts of which features and pages are used on the web, the phone app and through AI, with the Workloop team. No text, names, emails or ids are ever sent. It is on by default; admins can turn it off and see exactly what is sent in **Settings → Privacy**. See [docs/usage-statistics.md](docs/usage-statistics.md).
- Tickets remember whether they were created on the web, in the phone app, by an AI app or by a form.
- Set `DO_NOT_TRACK=1` on a staging copy or in CI and it never sends usage statistics.

### Fixed

- The AI connection's API reference showed bits of code instead of a description for about 15 actions.
- The app no longer fails to open when the server runs a newer version before its database update has finished.

## [0.3.8] - 2026-12-30

### Added

- Pages that fail to load show **Try again** and **Go home**. Unknown links show a **Page not found** screen.
- Paste Markdown into ticket descriptions and comments to format it directly in the editor, or use `/markdown` to insert an editable Markdown block.
- The project List view shows who reported each ticket in a Reporter column by default. Use **Display** to hide it. CSV exports include Reporter when it is visible.

### Changed

- CI fails on lint warnings, checks that dependencies are declared and used, and runs unit tests in parallel with a coverage summary. The repository sets a shared Node.js version and formatter configuration.
- Split large screens, including AI connection, timeline, dashboard, and ticket details, into smaller components and added tests for the extracted code.

### Fixed

- Form autosave enables Publish after saving text with extra spaces. Changing a question to checkboxes clears an incompatible ticket-title mapping so the form can still be published.
- Ticket description save errors now say that the description edits could not be saved.

### Security

- New AI connection tokens default to read-only access and require an expiration date. Existing active tokens without an expiry get 90 days, and changing your password revokes your tokens.
- Tightened API rate limits, request size limits, trusted proxy handling, and outbound destination checks.

## [0.3.7] - 2026-12-29

### Fixed

- Board columns match the Workflow order and stay the same width, even with long status names or ticket titles (WL-142).
- Tickets stay visible on the Board when their status moves into the Done group without a completion date.

## [0.3.6] - 2026-12-29

### Added

- Send invitations to several people at once from onboarding or Settings › People when workspace email is connected. You can also create one-time links to share yourself.
- Keep multiple Docs open in tabs above the editor. Open tabs stay available when you switch spaces during the same browser session.
- Paste Markdown into Docs to format it in the editor, or upload a Markdown file and edit its contents in the document.
- Create tickets and Docs with inline image attachments through the AI connection (WL-140).
- Open PDFs, images, Markdown, plain text and CSV links in a closable preview in Docs and tickets (WL-141).

### Changed

- Sub-tasks appear below Links and Attachments in ticket details.
- Change or clear a ticket's assignee directly from its Board card.
- The Status dropdown is visible directly on each editable ticket row in List view.
- Profile: "Signed-in phones" shows only once you've signed in on a phone, since the phone app isn't out yet.
- Pages no longer sit in a narrow centred column: Integrations, Settings, Project settings, Inbox, forms and doc space homes use the full width (app cards add columns as the screen grows). Doc pages and the client portal stay centred for reading.
- The client portal switch moved from a project's Integrations tab to Project settings › Client portal. Integrations now shows only apps, with tabs for each kind and status chips.
- One look across the app: every progress bar uses the same thin grey track with a coloured fill; notices, small boxes and icon squares share one style; option switches (List/Grid, Basic/WQL, filters) look the same everywhere; corners are a little rounder.
- Storage and two-step sign-in show the same meter card.
- Settings › AI connection: clearer Access section with an On/Off tag, and easier-to-read exceptions for teams and people.
- Settings › Notifications: a coloured icon for each kind of notice (other icons stay grey; colour marks status or kind only); Profile: the device time zone hint sits under the picker; Email: the card is wider.

- Light is the default theme for new installs and new browsers. Anyone who already picked a theme keeps it.
- A theme button (Light, Dark, System) sits next to the notification bell in the header.
- Board columns have more room for tickets on tablets and larger screens.
- Settings › People: People and Invites are now two tabs, each with a count.
- Settings › Teams shows up to five people on each card, with leads first and names in alphabetical order within each group. **See all** opens a side panel with search and **Add people**.
- Settings › Roles: roles are listed by level, highest first.
- Settings › Security: two-step sign-in shows a status card (on or off, how many people use it, who hasn't set it up) and the rule below it, with the one step to unlock the switch shown inline.
- Settings › Roles: each access level has its own colour (Owner amber, Admin violet, Member blue, Guest and Viewer grey), so custom roles show which level they're built on.

### Fixed

- Setup has show/hide controls for the owner password and Workloop secret. Signed-in users who revisit the sign-in page go to the app or to two-step verification if required.

### Fixed (QA on 0.3.5, WL-34 to WL-54)

- The browser tab names the page you're on, then the project, then the workspace (e.g. "List · Customer Portal · Acme"); a ticket shows its key and title. It updates as you move around, not only on reload. The icon is always Workloop's (WL-48).
- Dashboard: the storage meter shows only for admins who manage media. Archiving a project shows an Undo button (WL-49).
- Browser tests: Mac keyboard shortcuts for Home/End, wait for comment saves, focus before typing, slower placeholder check (WL-50). The forms journey verifies that the List filter hides form-created tickets and keeps manually filed tickets visible.
- Accessibility: labels on the Blocked switch, date format and profile picture upload; stronger red and green text in light mode; clearer menu labels and ⌘K hint; progress bars read out their percent.
- New ticket fits on phones: Create ticket and the toolbar no longer run off the screen (WL-34).
- Settings › Roles no longer crashes when New role is pressed before the list loads (WL-35).
- Settings on tablets: fields stack until there's room, and the settings menu is a tab row below 1024px (WL-36).
- Doc header fits at any width: extra buttons move into More, and the pages tree opens as a panel below 1024px (WL-37).
- No more hydration error (React #418) when a saved session loads before the page (WL-38).
- Dashboard project cards and Settings › Activity filters fit on phones and at 1024px (WL-39, WL-40).
- Activity log entries for ticket comments show the ticket and appear under its project filter (WL-41).
- Accessibility: named controls, no nested controls in backlog rows and the docs tree, better contrast (WL-42).
- The description box says "Add a description…" to people who can edit, even if their rights load late (WL-43).
- Tab rows scroll to the current tab on phones (WL-44); the timeline Views button and Integrations search fit (WL-45).
- Settings › General: Discard works with an invalid value, and the sprint length limit is shown (WL-46).
- A trashed project shows only its trash notice, not "Couldn't load the board" (WL-47).
- The delivery log states the real retry times (WL-51); email provider "Other" clears Gmail's server (WL-52).
- The message after a bulk delete finishes (WL-53); New project only shows for roles that can create projects (WL-54).

## [0.3.5] - 2026-12-28

### Added

- **Notifications side panel.** **See all** in the bell, on My work and in Ctrl/Cmd + K opens all your notifications in a side panel (All or Unread, Mark all read) without leaving the page. Inbox is no longer in the left menu; its page still works.
- **WQL, Workloop Query Language (WL-31).** Find exactly the tickets you want with one line, like Jira's JQL: `assignee = me() AND statusCategory != Done ORDER BY priority DESC`. Fields for project, status, type, priority, people, watchers, labels, sprint, milestone, parent, form, dates, points, words in titles, descriptions and comments, and custom fields by name. `AND`, `OR`, `NOT`, brackets, `IN`, `IS EMPTY`, `ORDER BY`, and functions like `me()`, `openSprints()`, `startOfWeek()` and `-7d`. `kind = doc` and `kind = form` search docs and forms. The query box colours the query, suggests fields and values as you type, and underlines mistakes with a note on how to fix them. Use it on the new **Advanced search** page, with **Basic | WQL** in a project's List (saved in Views), as a **WQL query** card on My work and dashboards, from **Search everywhere** in Ctrl/Cmd + K, and through the AI connection. A query only finds what you can see. See docs/wql.md.
- **Automatic time tracking (WL-24).** The ticket panel shows how long a ticket was in progress, worked out from its status history: only working hours (9:00–17:00, weekdays, the assignee's time zone, skipping time off), against the Hours estimate. Nobody logs time by hand. See docs/time-tracking.md.
- **Export tickets as CSV (WL-33).** **Export** in a project's List view downloads the tickets on screen, with the same filters, sort and columns (up to 5,000). Each ticket list on My work has a download button too.
- **Export dashboard widgets as CSV (WL-23).** **Export** at the top of a dashboard downloads any widget's numbers at once, with the same filters and dates as on screen. A new **Export analytics** permission decides who can; Owner and Admin have it, and others can get it through a custom role.
- **Forms for several projects (WL-30).** In a form's Sharing tab, **Members of chosen projects** lets you pick more than one project (up to 20) from a searchable list; anyone who can see one of them can fill the form. Forms set to one project keep working as before.
- **Publish forms.** A new form is a draft until you press **Publish**; its link doesn't work before that. Once a form is live, edits to its title, description and questions are still saved as you type but stay unpublished until **Publish changes**, so people filling it never see a half-edited form. **Discard changes** goes back to the published version, and **Preview** lets you try your unpublished version. Forms made before this update count as published.
- Drag form questions into a new order by the handle at the top of each question.

- Priorities per project (Project settings › Priorities). Rename them, pick an icon and colour, add your own (for example "P0 Blocker"), drag to set the order, and delete one by moving its tickets to another. A new project starts with Urgent, High, Medium, Low and No priority. Each priority counts as one of those five levels, so My work, dashboards, sorting and the AI connection keep lining up across projects.
- Copy labels from another project (Project settings › Labels › Copy from project). Labels the project already has are skipped.
- Copy the workflow, ticket types, priorities and custom fields from another project too (Copy from project on each settings tab). It only adds what's missing, by name, so existing tickets aren't touched.
- Duplicate a project without its tickets (Project settings › General › Duplicate project): same settings, workflow, ticket types, priorities, labels and custom fields, and optionally the same members. Tickets, sprints, milestones and integrations stay behind.
- WL-17: analytics permissions. New permissions under Analytics in Settings › Roles decide who sees other people's numbers on the dashboard: people in teams they lead, people in projects they lead, or everyone, plus Share dashboards for shared dashboards later. Owner and Admin have them all; members get them through a custom role. Teams can now have leads (the crown in Settings › Teams). Everyone still sees their own numbers. The checks run in the database on every request.

- WL-18: dashboard filters for any field. Pick a quick date range or custom dates with a calendar, and add conditions on project, team, assignee, reporter, type, status, status group, priority, label, sprint, milestone or custom fields (is, is not, is empty, is not empty). Filters can be saved and reused. See docs/dashboard.md.

- WL-19: dashboards you arrange yourself. Overdue and Workload show 10 rows, with Show all opening the full list in a side panel, a page at a time. Choose Customise to add, remove, drag and resize widgets, and give a widget its own filter (for example one Throughput per team). Have several dashboards and switch between them from the name at the top; each person's are saved for them. A widget your role can't see can't be added. See docs/dashboard.md.

- WL-20: shared dashboards. Share a dashboard with people, teams or everyone from the Share side panel. Others find it under Shared with you, see their own numbers in it, can change its filter for themselves and make a copy; only the owner changes it. Sharing with teams or everyone needs the Share dashboards permission. Admins can make one dashboard the default that new people start from.

- Arrange the project overview yourself: move, resize and remove its cards, and add charts for just that project such as cycle time, cumulative flow and breakdown. Drag the project tabs into your own order. Both are yours and the same on every project.
- My work you arrange yourself: move, resize and remove its cards and add more. Ticket lists can show tickets assigned to you, reported by you or that you watch, with search, filters (due, priority, status, project, blocked, recently done), grouping and sorting, all kept per list. New cards: Coming up (two-week calendar), Your sprints and Your week, plus dashboard charts for your own tickets.
- WL-22: a weekly summary email on Mondays for people who see other people's numbers: last week's done, new, open and overdue counts, projects that are slipping or at risk, and the oldest overdue tickets, counting only what they can see. Sent through the email connection; each person can turn it off in Settings → Notifications.
- WL-14: a 1:1 view of one person's work, by sprint, month or year: what they finished, reviewed, commented on and carried over, how long their work waited in review or on someone else's ticket, and reopened tickets with reopen counts. No ranking. Open it from **1:1 view** on the dashboard or by clicking a name in Workload; everyone can see their own.
- WL-21: flow widgets. Cycle time (85% of work done within N days), Ageing work (what's been in progress too long), Cumulative flow, Sprint report (committed, added, removed, done, carried over) and Breakdown by any field, including custom fields. Status and sprint changes are now kept for these, even with history switched off.
- A copy button next to the project key on the project overview.
- A **+** button in each board column's header opens New ticket with that status (and the current sprint) already chosen.
- Codex steps: connect Codex (terminal, editor extension and app) with `codex mcp add` and sign in with `codex mcp login`, or use a token.
- Star projects, doc spaces and forms (the gold star on hover, in the side menu or on their pages). The side menu lists starred ones first, then the rest from A to Z, and shows 5 of each with Show more leading to the full page. Stars and recent visits are yours and follow you to other devices and the phone app.
- Switch project from the project name at the top left of any project page. It opens a list of your projects (starred first) and keeps you on the same tab.

### Changed

- **A new look.** A fresh colour theme in light and dark mode: calm greys, a violet brand colour, a dark left menu and the Inter font. Project, status, type and label colours you never changed move to the new set; ones you picked stay as they are.
- **Priorities show arrows, like Jira:** double up for Urgent, up for High, equals for Medium, down for Low. Priorities you renamed or gave your own icon keep it.
- **Easier-to-read timeline.** Bars are rounded with a stronger fill and outline, show the assignee's picture when there's room, late tickets get a red ring, weekends are shaded, and today is a clear line with a label. To-do work is blue.
- **Dashboard edit mode looks different.** Customise shows an "Editing layout" bar and a dashed frame around each card. While you drag a card, its new place is marked and a preview follows the pointer; after the drop the card stays put instead of jumping back first.
- The settings menu stays in place while the page beside it scrolls, and the left menu no longer moves when a page scrolls. Each page opens at the top.
- **Media library** moved out of the left menu; find it in Settings.
- The Media library storage card is clearer: database and file storage each with a big number, % used and a bar, file counts, and the largest tables.
- The AI app setup panel is cleaner: numbered steps with a line between them, and notes and warnings in boxes.
- Changes made by Workloop itself (automations, merged pull requests) show "Workloop" with a computer icon on a grey circle instead of "Someone".
- Board cards are rearranged: priority at the top right, labels in their own row, dates and the assignee at the bottom.
- WQL queries are darker and bolder, so they're easier to read.
- Checkboxes are easier to see, mostly in dark mode.
- **Clearer Project health cards.** % done as a ring in the health colour next to the reason, and Open, Overdue and Pace in one row (overdue in red).

- WL-27: a ticket's Development (pull requests, branches and commits from GitHub or Bitbucket) is now its own block in the right-hand column, under Properties: one line each for pull requests (with how many are open, merged and closed), branches and commits. Clicking a line opens a side panel on that tab: Pull requests grouped Open, Merged and Closed, Branches, and Commits grouped by day, split by repository when there's more than one. The hand-pasted pull request link and the branch name to copy moved into the same panel.
- One set of UI rules for every screen (docs/ui-rules.md): a fixed set of text sizes, spacing steps, card padding, corners and meaning colours. Pages now line up: settings pages use the same title and side padding as the rest of the app, cards sit 16px apart, small uppercase labels look the same everywhere, and green, yellow, red and blue text switch correctly in dark mode.
- The Projects, Docs and Forms pages are grouped Starred, Recently opened and the rest. Doc space and form cards have a coloured icon and wash, a big page or response count, and say when they were last edited; forms say whether they're accepting responses and whether they make tickets.
- Customise on the project overview moved to the header, next to Settings.
- Projects, Docs and Forms open as a list by default, one row each with the main details (fewer on phones). A List / Grid switch at the top shows cards instead, and each person's choice is kept per page in their browser. Cards are smaller: up to 4 in a row on wide screens.
- New grid cards for doc spaces and forms. A space card shows its coloured icon, name, description and a row with pages, members and when it was last edited, with a second sheet peeking out underneath so it reads as a pile of pages. A form card shows its coloured icon, Open or Closed, who can fill it, whether it makes tickets, and its response count large at the bottom.
- Each doc space and form has its own colour, the same everywhere: in the side menu, on its card, on its page and in pickers. Each kind of question (short text, long text, dropdown, checkbox, date, file, rating) has a colour too, in the form builder, the responses summary and the ticket field mapping. The form builder's top bar uses the form's colour, and each question shows its number (1, 2, 3…) in a grey box outside its card; the same numbers show on responses and in the summary.
- Viewing a form response: the side panel shows the form's icon, Newer and Older arrows to move between responses, who sent it, when, from where and its ticket in one box, then each answer with its question's number and how many were answered.
- AI apps are grouped by who makes them, on the Integrations tab and in Settings › AI connection. Claude is one card for the Claude app (web, desktop and phone) and Claude Code; ChatGPT is one card for ChatGPT and Codex. A card shows a small tag for each, with a check on the ones you connected, and its side panel has a tab for each with what kind it is (chat app or coding agent), that it's personal, and its steps. This leaves room for more kinds later, such as agents.
- The Integrations tab header is simpler: one "N of 14 apps connected" summary with a progress bar, filters by kind and by status as two compact switches, and a search box (searching "codex" finds ChatGPT).
- A ticket's sections (Sub-tasks, Links, Attachments, Linked docs, Activity) each have a soft colour and icon, so they're easier to tell apart.
- A ticket's description box is at least 5 lines tall and the comment box at least 3, so there's room to start writing (also in the new ticket form).
- The dashboard is now one view for everyone who may see it, instead of a personal and a team view. Workload shows only the people your role lets you see, and people who can't see others' numbers start with their own tickets. The filter is saved with each dashboard instead of in the page address.
- More colour where it means something: charts use blue, green, yellow, violet and cyan, with done always green; number cards show a coloured icon; the dashboard's change chip is green when better and red when worse. Progress bars are coloured by how they're going: against time used when there's a deadline (green on track, yellow a little behind, red far behind or late), otherwise yellow, blue, then green as they fill. @person mentions are blue, #ticket mentions green, and mentions of you yellow. Sprint rows show a percentage, time left and counts in words, and say when work was left over. The timeline can colour bars by status, person or priority (Display › Colour by) with a colour key, shows each ticket's status on its bar, and crosses out done work. Workload cells with work are lightly tinted.
- Standard colours for meaning, in light and dark mode: green for good or running, yellow for needs attention, red for failed or late, blue for information or planned. The Scrum badge is blue and Kanban green; planned sprints and open milestones are blue; active sprints and finished milestones green; failed GitHub deliveries red; unused media and the offline notice yellow.

### Fixed

- Project icons in the project switcher were hard to see on coloured backgrounds.
- Two quick changes to a form's settings in a row no longer fail with "Someone else saved a newer version".

- A merged pull request now also closes tickets named only in its commit messages (for example several tickets in one pull request), not just those in its title, branch name or description. Only commits pushed to its branch since that branch was last merged count, so long-lived branches don't close everything they ever mentioned. Works for GitHub and Bitbucket, when "Move tickets to Done when the pull request merges" is on.
- The Workload and Timeline grids scroll up and down again: they fit the window and scroll inside it, with their headers kept in view.
- My work cards no longer pad their content twice, so it lines up with each card's title.

## [0.3.4] - 2026-12-26

### Changed

- **Watchers hear what changed (WL-8).** Editing a ticket's title or description now tells the people watching it, not just status changes, and the notice says what happened: "Priya changed the title of WL-2", "Priya edited the description of WL-2", "Priya changed the title and status of WL-2", "deleted" or "restored". Quick edits by the same person within 10 minutes join the notice that's already there (moved to the top, no second pop-up) until it's read. The same words show in the bell, Inbox, My work, pop-ups, browser push and notification emails; an edit made after the notice was emailed gets a notice of its own, so it's emailed too. Board moves and other small changes don't notify, and you're never told about your own edits. Settings › Notifications › Watched changes turns these on or off. The **Watch** button at the top of a ticket is now an eye, green while you're watching and crossed out when you're not, so it's no longer mistaken for notifications.
- **Dropping cards on the board is easier.** The whole column takes the card, its header and **Add ticket** row included, and the column you're dragging into lights up while the card is over any part of it. The nearest card in that column decides the spot, so cards no longer jump to a neighbouring column near the edges.
- **One-click update is now the only way to update from inside Workloop.** Update now, in the banner or in Settings → Updates, opens one side panel. If GitHub isn't connected yet, the panel asks for a token (the Create a GitHub token link chooses the permissions for you), then connects and starts the update straight away, with its progress in the same panel. While GitHub is still merging the release, **Cancel update** stops it and nothing changes; once Vercel is deploying it, the button greys out as Can't cancel now. To connect before a release is out, Settings → Updates has a Connect button. If the saved token expired or was deleted on GitHub, Workloop forgets it and the panel asks for a new one instead of failing every time.
- **Connecting GitHub adds the Update Workloop action if your repository is missing it.** The token link now also chooses Contents and Workflows write, and Workloop uses them once to add `.github/workflows/update-workloop.yml` (copied from the version you run). A spinner shows while it connects, and Workloop then says you can remove Contents and Workflows from the token, since Update needs only Actions. Tokens with only Actions still work when the action is already there; otherwise the message says which permissions to add.
- **Settings → Notifications → Email has a Set up email button** for owners and admins while email isn't connected; it goes to Settings → Email. Others still see who sets it up.
- **Pulling past the top or bottom of a page** (the elastic bounce on Mac and phones) shows the left menu's colour instead of a white strip.

### Removed

- **The step-by-step "Updating by hand" instructions inside Workloop.** They're now a guide on the Workloop website, linked as "Update by hand" from Settings → Updates and from the update panel. The One-click updates section in Settings → Updates is gone too: the token is asked for only in the update panel, and once connected a "Connected to GitHub" line with a Manage button holds Disconnect and automatic updates.

## [0.3.3] - 2026-12-26

### Added

- **Reply to a comment** (WL-15). Every comment has a Reply button; replies show in one box under it, oldest first, and long threads fold to the latest replies. Replying to a reply stays in the same thread, quotes the reply you answered (click the quote to jump to it) and starts with an @mention of that person. Viewers can reply too. The API takes `parent_id` when you comment, and returns `reply_to_id`, the comment that was answered.
- **Double-click your own comment to edit it** (WL-15), or double-tap on a phone. Edit in the comment's menu still works.
- **Much more in Docs pages (WL-12).** Pages get every free Tiptap feature:
  - **Text:** underline, text colour and highlight (colours that read in light and dark mode), subscript and superscript, alignment, and a reading shown above text (ruby). The toolbar over selected text has a **colour** button and a **More** button for alignment and the rest. Smart quotes, dashes and arrows as you type.
  - **Blocks** in the **/** menu: **collapsible sections**, **formulas** (LaTeX, on their own line or inside a sentence; click one to edit it), **YouTube** and **Twitch** videos (or just paste the link), **audio** from a link, and **any file** as a link (paste or drop it too). Code blocks get syntax colours.
  - **Pictures show in place while they upload**, faded with the loading shine and **Uploading…**, instead of a message in the corner, from the header button, the **/** menu, paste or drop. You can keep writing meanwhile. Only you see the preview; people editing with you see the picture once it's stored.
  - **Alt text for pictures**, in pages, ticket descriptions and comments: click a picture and choose **Add alt text** to describe it for people who use a screen reader. Public pages, search and the AI connection use the description. New pictures no longer get their file name as alt text.
  - **Emoji:** type **:** and a name, like `:rocket`.
  - **Writing help** in the page header: an **Outline** of the headings that jumps to each one, **Find and replace** (Ctrl/⌘ F), and a **View** menu with focus mode, showing spaces and line breaks, and the word and character count.
  - Public page links, version history, search and the AI connection all understand the new blocks: formulas read as `$…$`, sections as their title and text, videos as links. Public pages only play videos from YouTube and Twitch.
- **Copy a link to one comment (WL-10).** Every comment's **⋯** menu has **Copy link**, for anyone who can see the ticket. Opening the link shows the ticket, scrolls to that comment and marks it for a moment, in the side panel or on the full page. If the comment was deleted, the ticket opens with a short note saying so.
- **Email connection (WL-5, part 1).** Admins connect one email account (SMTP) for the whole workspace in **Settings → Email**. Pick a provider (Gmail, Google Workspace, Microsoft 365, Zoho, Resend, SendGrid, Mailgun, Postmark, Amazon SES or any other) and the server and port fill in; a **See the guide** link opens that provider's steps on the Workloop website. Connecting signs in to the mail server and sends you a test email, and nothing is saved unless both work. The password is stored encrypted and never shown again. Each project's **Integrations** tab shows it as **Connected (workspace)**. Notification emails themselves come in part 2.
- **Notification emails (WL-5, part 2).** With email connected, people get their notices by email: assigned, mentions, comments and changes on tickets they watch. At most one email every 5 minutes per person, leaving out anything already read in the app (and no email if everything was). **Settings → Notifications → Email** turns emails on or off and picks which kinds. Every email has an unsubscribe link, plus the one-click unsubscribe Gmail and Yahoo look for; the same switch turns emails back on. Failed emails retry after 1, 5 and 30 minutes and 2 hours. If the connection breaks (a changed password or revoked key), sending pauses, Settings → Email shows **Failing** and admins get a notice in the app.
- **Notifications go out on a schedule without setup.** Each deploy asks Supabase to send what's due every 2 minutes (pg_cron), so retries, emails and browser notifications go out even when nobody has Workloop open (before, a browser notification for a change made by the AI connection or GitHub waited for the next change in the app). `npm run notify:send` does it by hand.

### Changed

- **Board cards name their parent ticket**, above the title (for example "APCOG-1 AI control of the app…"); hover it for the full name. The board and backlog API return `parent` ({id, key, title}) on each card.
- **A ticket's activity shows the newest first** (WL-13). The comment box is at the top, the latest comment or change is right under it, and Show older activity is at the bottom.
- Chat, webhook and email retries stop after 2 hours (1, 5, 30 minutes, 2 hours); the 12-hour retry is gone.
- **Browser notifications work without setup.** Workloop makes their keys from `WORKLOOP_SECRET`, so there are no VAPID keys to generate or add to Vercel. Your own keys are still used if you set them. If `WORKLOOP_SECRET` changes, everyone turns browser notifications on again; Settings → Notifications says so.
- **Settings menu headings are easier to read**: Workspace and My account are bold and full black (white in dark mode).
- **New Workloop logo**: two linked rounded loops, in place of the ring. It's in the browser tab, sidebar, sign-in pages, app icons, push notifications, the share image, the Slack and Teams app icons and the footer of public doc pages. A logo uploaded by your admin still takes its place inside your workspace.

### Fixed

- Creating a ticket no longer fails with an error when another ticket in the project has a broken board position. The API now refuses broken positions (`rank`) instead of saving them.
- Pasting cells from Excel, Word, Numbers or Google Sheets into a ticket, comment or doc page pastes the text again, instead of uploading the picture of the cells those apps add to the clipboard.

## [0.3.2] - 2026-12-25

### Added

- **Tables, images and a toolbar in ticket descriptions and comments.** The new-ticket form has a formatting toolbar above the description, like Jira's: headings, bold, italic, strikethrough, code, link, bulleted and numbered lists, checklist, quote, code block, divider, **table** and **image**. The same toolbar shows on a ticket's description and in the comment box while you're writing. Type **/** for the same blocks as in Docs (tables, images, headings, lists and more). With the cursor in a table, a small menu adds a row or column or deletes a row, column or the table. Pasted, dropped or picked images show in place straight away with an **Uploading…** shimmer on them, and you can keep writing while they upload; Save, Comment and Create wait until they're done, and an image that fails to upload is taken out with a message. In the new-ticket form images upload to the ticket as soon as it's created. Images in comments are stored with the ticket's attachments, like images in the description. Tickets, comments and Docs pages now share one document format, and the AI connection reads tables as Markdown tables.

### Changed

- **Recent activity on a project's Overview shows the latest 10.** **Show more** opens the full history in a side panel, like ticket details, and **Show more** at the bottom of the panel loads older activity a page at a time. Long ticket titles now wrap under the ticket key, left-aligned, instead of being pushed to the right. A ticket in the list opens in its side panel, or in a new tab with Ctrl/⌘-click.
- **The media library says clearly where each file is used.** In the **Used in** column, the file's side panel and the Remove dialog, every place says what it is and where: **Ticket · WL-2 Login page** or **Doc · Engineering › Release notes**. A page that was never named shows as _Untitled page_ in grey, with its space, so it's no longer a bare "Untitled". Each one opens the ticket or doc; in the Remove dialog it opens in a new tab, so you can check a file before removing it.
- **Save and Cancel for descriptions and comments.** A ticket's description no longer saves by itself while you type: under the editor, **Save** stays greyed out until you change something (and again if you change it back), and **Cancel** puts back the saved text. Edits you leave without saving show "Unsaved changes" and are kept if you close the ticket. A new comment has **Comment** and, once you've written something, **Cancel**; editing a comment greys out **Save** until the text changes. Ctrl/⌘ + Enter still saves.
- **Pages open at once, with a shimmer while they load.** A click on a page, a project tab or a Settings item switches straight away, even on a slow connection: the menu and tabs highlight the new page and a shimmer shaped like it shows until the page and its data arrive. Project, Settings and Docs frames stay in place and only the part that changes shimmers. A ticket's side panel, project settings tabs, form tabs and dashboard filters switch without asking the server first. The first load of the app shows the menu, top bar and page as placeholders instead of a logo. The Integrations tab, Settings › AI connection and Settings › Chat apps show card-shaped placeholders, and cards no longer show "Not connected" for a moment before their status has loaded. Every loading placeholder now has a soft moving shine, in light and dark mode, and stays still for people who turn motion off.
- **Connected shows in green.** On the Integrations tab, Settings › AI connection and Settings › Chat apps, a connected app's card and side panel show its status with a green dot and green text, in light and dark mode; apps that aren't connected stay grey. A connected AI app's button says **Manage** and opens your connections in the side panel, and a Chat apps card that's set up says **Manage** in place of **Details**.

## [0.3.1] - 2026-12-24

### Added

- **Connect Claude and ChatGPT to Workloop.** Claude (claude.ai, the desktop and phone apps) and ChatGPT can now add Workloop as a connector with just your Workloop address, `https://your-site/api/mcp`. They open a **Sign in with Workloop** page where you choose what the app may do (read, change or delete) and press **Allow**. No token to copy. Workloop follows the current MCP sign-in rules (OAuth 2.1 with PKCE, app registration by metadata document or dynamic registration, and resource-bound tokens that last an hour and refresh themselves).
- **Browser sign-in for code editors.** Claude Code, Grok Build (formerly Cursor), VS Code and Antigravity can sign in the same way, through the browser you're already signed in to. A personal access token still works as a fallback.
- **Quick setup for each AI app** in Settings › AI connection and on the Integrations tab: **Add to Grok Build** and **Add to VS Code** install Workloop in the editor in one click; Claude Code gets one command to copy; for Claude and ChatGPT, **Connect** shows the steps in Workloop with an **Open Claude** or **Open ChatGPT** button inside; Antigravity gets short steps. Each opens a side panel for that one app.
- **Connected apps in Profile.** Settings › Profile lists every AI app that signed in with Workloop, what it may do and when it was last used, with **Remove**. The AI connection switches and team or person exceptions in Settings › AI connection apply to these apps just as they do to tokens. **Sign out everywhere**, changing your password and turning an account off disconnect them at once, and connecting and removing them is recorded in the activity log.
- **A new Integrations tab.** Every connection Workloop supports in one place, with logos, a count of apps and how many are connected, and filters by kind (AI apps, code, chat, developer) and by **Connected** or **Not connected**. Click a card to open a side panel, like a ticket's details: if the app isn't connected it shows the setup; once it is, it shows its repositories, channels or AI app sign-ins with their status, last activity and any failures, and Edit, Send test, Remove and **Add another**. Cards show how many each app has ("2 repositories", "3 channels") and a warning when one is failing. Everything happens inside the panel, with no window on top of it: adding a repository or channel, the webhook address and secret, edit, the delivery log and remove. Each card's button stays as a shortcut that opens the panel on that app's add form. **Settings › AI connection** and **Settings › Chat apps** use the same cards and side panel: each AI app's card shows whether you've connected it and how it connects, and each chat app's card shows whether it's on, its workspace and when Workloop last heard from it, with the steps, secrets and options in the panel.
- **Workloop's logo for AI apps.** The AI connection tells apps (on MCP 2025-11-25) Workloop's name, website and logo, from your site's own address. VS Code shows it next to the server. Claude doesn't use it yet and shows your site's favicon instead.
- **Fill forms from Slack and Microsoft Teams.** On a form's Sharing tab, **Send to Slack** or **Send to Teams** posts the form in a channel with a **Fill form** button. In Slack the button opens a window with the form's questions; in Teams it opens a dialog. When someone sends it, Workloop saves the response as the Workloop person with the same email, makes the ticket if the form's ticket setting is on, and replies under the post with who sent it, the ticket key and its status (only the key for private projects). In Slack, `/workloop form` lists the forms you can fill (`/workloop form bug` finds one by name); in Teams, mention the bot with **form**. People without a Workloop account can fill public forms only, and their Slack or Teams name shows on the response. Forms with file questions or more than 20 questions show an **Open in browser** button instead. Responses and the ticket's **From form** block show where each one was filled.
- **The web's Docs editor in the phone app.** The Workloop app can now open a page in the same editor as the web (slash menu, tables, checklists, images, @mentions and live editing with others). The app asks for a one-time link that works once, for 60 seconds, and only for that page; it opens the editor already signed in as the same person, including two-step sign-in. The editor page is only for the app: nothing on the site links to it, search engines are told to skip it, and it needs the same access as the page itself. Removing the phone in Profile also signs out its editor. See [docs/mobile-app.md](docs/mobile-app.md).

### Fixed

- **Updates for copies deployed between releases.** Vercel's Deploy button copies `main` as it is that day, which can already include changes made after the last release. The "Update Workloop" action compared such a copy with the last release, so files changed since then (like the CHANGELOG) came up as conflicts and the update opened a pull request instead of finishing. The action now starts from the exact Workloop commit the copy was deployed from, or, for a copy that was updated before, from the release it installed last. The run log says which starting point it used.

### Updating from 0.3.0 or earlier

- This release changes `.github/workflows/update-workloop.yml`. Before your next update, replace that file in your repository with [the new version](https://github.com/Mahesh1356/workloop/blob/v0.3.1/.github/workflows/update-workloop.yml), or add the `WORKLOOP_UPDATE_TOKEN` secret so the action updates the file itself. Without it, updates still work, but a copy deployed between releases may get a pull request with conflicts. Copies deployed from 0.3.1 on already have the fix.
- **Slack and Teams admins:** to use forms in chat, update your chat apps once. Slack: in your Slack app, open **App Manifest**, paste the new manifest from Settings › Chat apps (it adds the `chat:write.public`, `channels:read` and `groups:read` permissions and the `/workloop form` hint), save, and choose **Reinstall to Workspace**. The request URL, signing secret and bot token stay the same. Teams: in Settings › Chat apps, **Download the Teams app** again and upload it in Teams as an update (it adds the **form** command). Workloop learns a team's channels when the bot is added to the team, and learns other channels when someone mentions the bot there.
- Three database changes (a list of the Teams channels the bot is in, the one-time links for the app's editor, and the AI apps that signed in with Workloop). They run by themselves on Vercel; on other hosts run `npm run db:migrate` as usual.
- Claude and ChatGPT reach your Workloop over the internet, so your site needs a public `https` address. The AI connection still needs `SUPABASE_JWT_SECRET` on the server, as before.

## [0.3.0] - 2026-12-24

### Added

- **Manual update guide** ([docs/manual-update.md](docs/manual-update.md)): check your version, back up the database, bring a release into a copy made by Vercel (a three-way merge with `git merge-tree`), a fork or a clone, run the database changes on Vercel or another host, check the result, go back to the previous version, and fix the common one-click update errors. Settings › Updates links to it.
- **Forms.** A new Forms section next to Docs. Build a form with short text, long text, dropdown, checkboxes, date, file upload and rating questions, and mark which are required. Share it with workspace members, with one project's members, or with anyone who has the link (no sign-in; a hidden spam trap and a limit of 10 responses per sender every 10 minutes). Responses show as a table and as a summary, and export to CSV. Tick **Create a ticket for every response** to turn each response into a ticket in a project you pick (existing or new), choosing the status, type and which answers fill the title, description, priority and due date; or press **Create ticket** on a single response. Tickets from a form show a **Form** badge and a **From form** block (which form, who sent it or "Public visitor", when, and where it was filled), and lists and boards can filter by form. New workspace permission: **Create forms** (owners, admins and members).
- **Phone app sign-in.** The Workloop app signs in with email and password (and the two-step code) and gets its own short access token and a refresh token, instead of browser cookies. Refresh tokens work once each; reusing an old one ends the phone's sign-in. See [docs/mobile-app.md](docs/mobile-app.md).
- **Signed-in phones in Profile.** Settings › Profile lists the phones signed in to the app, with Remove. Removing a phone, **Sign out everywhere**, changing your password and turning an account off sign phones out at once, and each sign-in and removal is recorded in the activity log.
- **Server info for the app** at `/api/v1/public/server`: product, version, the oldest app version this server works with, workspace name and logo, and which features are on.
- **Saving page text from the app.** `POST /api/v1/docs/{id}/content` takes a page as Tiptap JSON and merges it into the live page, so people with the page open see the change within a second or two.
- **My work refresh:** `/api/v1/my-work` answers an ETag, and 304 with no body when nothing changed. `/api/v1/me` now has `user.role_name` and a `dates` block that the app can rely on.
- **Workload view.** One row per person and one column per sprint (or per week in projects without sprints), counted by story points, hours or tickets. Each person has a capacity per sprint, set in Project settings › Members and changeable for a single sprint from the cell; cells turn amber near it and red over it. Drag a ticket to another person or sprint to reassign it. Time off ("away from / until") lowers capacity for those days in every project.
- **Hours estimate on tickets**, next to story points, for counting work in hours.
- **Timeline view.** A third view next to Board and List: each ticket is a bar from its start date to its due date, with the same filters and saved views. Group by epic (folded into a roadmap at first), assignee, status or sprint; zoom between days, weeks and months; choose the columns on the left in Display. Drag a bar to move it, drag its ends to change the dates, and drag along an undated ticket's row to give it dates. Sprints show as shaded bands, milestones as flags, and "blocks" links as arrows (red when a ticket starts before the one blocking it ends).
- **Project access for members.** When you invite a member, choose **All projects** (every workspace project, including ones created later) or **Selected projects** (only the ones you tick, with a project role). Change it any time in Settings › People › Project access. New projects stay hidden from members on selected projects until someone adds them. It's enforced in the database, and changes are always recorded in the activity log.

### Changed

- Settings › Updates no longer suggests a JSON export before updating (there isn't one); it points to the database backup step in the manual update guide.
- **Slack app icon.** The Slack manifest now sets Workloop's background colour, and Settings › Chat apps has a **Download icon** button next to Copy manifest with the one upload step, because Slack doesn't let a manifest set the icon.

### Database

- Five new migrations (project access, timeline views, workload, forms, phone app sessions). They only add, and run during the Vercel build.

### Updating from 0.2.2

- No workflow files change in this release, so the "Update Workloop" action needs no extra token. From 0.2.1 or 0.2.0, first follow the 0.2.2 step below.

## [0.2.2] - 2026-12-23

### Fixed

- **Updates for copies made by Vercel's deploy button.** The "Update Workloop" action failed on these copies: their history isn't linked to Workloop's, so `git merge` reported every file as a conflict, and the push tried to add Workloop's CI workflow, which GitHub's built-in token isn't allowed to do. The action now works out which version your copy started from, merges the release's changes as one new commit (your own changes are kept, and real conflicts still go to a pull request), and leaves your copy's workflow files as they are. Workloop's CI workflow is no longer added to copies.
- Settings › Updates now says so when your repository doesn't have the "Update Workloop" workflow yet, and where to get it.

### Updating from 0.2.1 or 0.2.0

- This release changes `.github/workflows/update-workloop.yml`. Before you run the update, replace that file in your repository with [the new version](https://github.com/Mahesh1356/workloop/blob/v0.2.2/.github/workflows/update-workloop.yml) (or add it, if your copy doesn't have it yet). The old version of the action can't update copies made by Vercel. If you added the `WORKLOOP_UPDATE_TOKEN` secret, the action updates the file itself.

## [0.2.1] - 2026-12-23

### Added

- **One-click updates:** connect GitHub once in **Settings → Updates** with a token that can only start Actions in your copy of Workloop (stored encrypted). **Update now** then installs a release from inside Workloop, shows its progress, and offers to reload when the new version is live. Optional automatic updates, off by default, install the newest release once a day. The manual steps stay as a fallback.

### Database

- One new migration (`update_link`, readable only by the server). It only adds a table and runs during the Vercel build.

### Updating from 0.2.0

- No workflow files change in this release, so the "Update Workloop" action needs no extra token. After updating, connect GitHub in **Settings → Updates** to install the next releases with one click.

## [0.2.0] - 2026-12-23

### Added

- **Chat and webhook notifications** for each project and docs space: Slack, Microsoft Teams, Discord, Google Chat, or your own https webhook (signed with HMAC-SHA256). Pick the updates to send (ticket created, status changed, assigned, new comment, sprint started or completed, new doc), send a test, and see a delivery log with "Send again". Failed sends are retried 5 times over about 15 hours. Webhook addresses are stored encrypted.
- **Slack app** (your own Slack app, set up in Settings › Chat apps): `/workloop` command and a message shortcut to create tickets, and previews of Workloop ticket links.
- **Microsoft Teams bot** (optional, your own Azure bot): create tickets from Teams, with a downloadable app package. Plain Teams webhook notifications stay the simple default.
- **Intercom**: create or link a Workloop ticket from a conversation note, see the linked conversation on the ticket, and get a note back in Intercom when the ticket's status changes.
- **Open tabs follow the signed-in account**: when someone signs in as another person in one tab (for example by accepting an invite), or signs out, the other open tabs reload as that account or go to the sign-in page, and the previous person's cached pages are cleared.
- **Site address sets itself:** links in invites, notifications and chat apps no longer need `APP_URL`. On Vercel, Workloop uses the project's production domain, which follows a custom domain after the next deploy. Elsewhere, it saves the address Workloop was set up on; if an admin later opens it at a new address, Workloop offers "Use this address". Admins can see and change it in **Settings → General → Site address**. `APP_URL` still wins when set.
- **Brand logos** for Slack, Discord and Intercom in the notification channel picker and Settings › Chat apps (Teams, Google Chat and webhooks use plain icons).
- Every pull request now runs typecheck, lint, unit, database and API tests, the production build and the browser journeys, with one required result, "All checks passed".

### Fixed

- On Vercel without `APP_URL` set, ticket notifications (status change, new ticket, comments) failed with "Unexpected error while sending", because Vercel's own address has no `https://`. Workloop now adds it. The delivery log also shows the real reason when a send fails unexpectedly.

### Database

- Three new migrations (notifications, chat apps, site address). They only add tables and run during the Vercel build.

### Updating from 0.1.0

- This release changes `.github/workflows/ci.yml`. If your copy of Workloop was made before this file changed, GitHub's built-in token can't apply that change, so the "Update Workloop" action needs the `WORKLOOP_UPDATE_TOKEN` secret once (see docs/updating.md). Copies made from the newest main already have it and update without the secret.
- No new environment values are needed. Slack, Teams and Intercom are set up in Settings › Chat apps.

## [0.1.0] - 2026-12-22

- First-run setup and onboarding: company name and logo, first project (ticket key suggested from the company name), invite links.
- Invite links with roles (member, admin, guest with chosen projects); single use, 7-day expiry, only the hash stored.
- Settings: general, people (roles, deactivate, ownership transfer), teams, security (require two-step sign-in), activity log, media library, notifications, updates, profile and about.
- Switch to stop recording ticket and doc history to save database space (the switch itself is always logged).
- Update banner and the "Update Workloop" GitHub Action; CI workflow.
- Security headers (CSP, HSTS, frame blocking), service worker for offline reading, build-time database migrations.
- "Support Workloop" note (once a day) and "Suggest a feature" form.

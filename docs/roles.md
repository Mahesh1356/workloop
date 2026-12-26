# Roles and permissions

Every person has a **workspace role**, and every person or team added to a project has a **project role**. Workloop starts with the roles most teams use in Jira:

| Workspace role | What it's for |
| --- | --- |
| Owner | Full control, including transferring ownership. Locked. |
| Admin | People, teams, settings, integrations and full access to every project. |
| Member | Works in projects and docs, and can create new ones. |
| Guest | Only the projects they're added to. Good for clients and contractors. |

| Project role | What it's for |
| --- | --- |
| Project admin | Everything in the project, including settings, members and integrations. |
| Developer | Creates, edits, moves and assigns tickets; plans sprints and milestones. |
| Reporter | Creates tickets and comments; edits only their own tickets. |
| Viewer | Reads the project and comments. |

Admins can edit these in **Settings › Roles**, or create their own (for example "QA" or "Team lead") with a checklist of permissions. Each role has an access level (Admin, Member, Guest or Viewer), and its permissions can only narrow what that level allows, so a custom role never gives more than its level. Default roles keep their level and can't be deleted; a custom role can be deleted once you pick a role to move its people to.

The permissions are checked in the database, so the app, the API and AI connection tokens all follow them; a token never does more than its owner's role allows. Workspace members on a project that's open to the whole workspace get the Developer role unless you add them with another role. Existing people kept their access: owners, admins, members and guests moved to the matching default roles, and project members to Project admin, Developer or Viewer.

## Project access for members

Each member has a project access setting, chosen when you invite them and changed later in **Settings › People › ⋯ › Project access**:

- **All projects** (the default): every project that's open to the whole workspace, including projects created later. Private projects still need adding.
- **Selected projects**: only the projects you tick, with the project role you pick (Developer by default). New projects stay hidden until someone adds them, and so do the rest of the workspace's projects. Projects they reach through a team stay open.

Owners and admins always see every project, and guests only see the projects they're added to, so the setting is only for members. It's checked in the database like the other permissions, only people who can manage people can change it, and every change is recorded in the activity log, even with history off. Switching a member back to All projects keeps the projects they were added to.

## Analytics: who sees whose numbers

Everyone with **See the dashboard** sees their own numbers and totals for the projects they can open. Seeing other people's numbers (workload per person, one person's throughput and overdue tickets) needs one of these permissions, found under **Analytics** in **Settings › Roles**:

| Permission | Sees the numbers of |
| --- | --- |
| See people analytics: teams they lead | People in teams where they're a lead |
| See people analytics: projects they lead | People in projects where they're the project lead, added directly or through a team |
| See people analytics: everyone | Everyone in the workspace |
| Share dashboards | (Used by shared dashboards: share a dashboard with teams or the whole workspace) |

Owner and Admin always have all of them. The built-in Member role has none of them; to give them to members, make a custom role at the Member level (for example "Team lead") and tick what it needs. Mark team leads in **Settings › Teams** with the crown next to a person; a team can have more than one lead. Project leads are set in each project's settings.

Like other permissions, these are checked in the database on every request, so the dashboard, the API and AI connection tokens all follow them. Project access still applies: nobody sees numbers from a project they can't open.

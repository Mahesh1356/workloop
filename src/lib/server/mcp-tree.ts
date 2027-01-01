/**
 * The AI connection's API reference as a tree, so an AI app loads only the branch it needs:
 * the groups (a few hundred tokens), then one group's actions, then one action's inputs.
 * Loading every action at once costs about 10,000 tokens.
 *
 * Each route belongs to the first group whose test matches its path, so the general Projects
 * group comes after the groups that take some of its sub-pages. A unit test checks that
 * every route lands in a named group, so a new route can't go missing.
 */

export type ApiGroup = { id: string; name: string; what: string; match: (path: string) => boolean };

const seg = (path: string) => path.split("/").filter(Boolean);
/** The part after /projects/[key], e.g. "statuses" for /projects/[key]/statuses/[id]. */
const projectPart = (path: string) => (seg(path)[0] === "projects" ? (seg(path)[2] ?? "") : null);
const top =
  (...names: string[]) =>
  (path: string) =>
    names.includes(seg(path)[0] ?? "");
const inProject =
  (...parts: string[]) =>
  (path: string) =>
    parts.includes(projectPart(path) ?? "\0");

export const API_GROUPS: ApiGroup[] = [
  {
    id: "tickets",
    name: "Tickets",
    what: "Create, read, change and move tickets; comments, links, epics and the backlog.",
    match: (p) => top("items", "comments")(p) || inProject("items", "backlog", "epics", "links")(p),
  },
  {
    id: "project-setup",
    name: "Project setup",
    what: "Statuses (workflow), ticket types, priorities, labels and custom fields of a project.",
    match: (p) => top("priorities")(p) || inProject("statuses", "types", "priorities", "labels", "fields")(p),
  },
  {
    id: "planning",
    name: "Sprints and milestones",
    what: "Plan, start and complete sprints; milestones and their targets.",
    match: (p) => top("sprints", "milestones")(p) || inProject("sprints", "milestones")(p),
  },
  {
    id: "views",
    name: "Views and search",
    what: "Saved views, combined boards, quick search, WQL queries and my work.",
    match: (p) => top("search", "wql", "my-work", "boards", "views")(p) || inProject("views")(p),
  },
  {
    id: "automations",
    name: "Automations",
    what: "Flows (triggers and steps), dry runs, run logs, approvals, templates and webhook addresses.",
    match: (p) => top("automations")(p) || inProject("automations")(p) || p.startsWith("/admin/automations"),
  },
  {
    id: "projects",
    name: "Projects",
    what: "List, create, rename, archive, copy and restore projects; members, board, capacity, workload, summary and activity.",
    match: top("projects"),
  },
  {
    id: "docs",
    name: "Docs",
    what: "Docs spaces and pages: create, read, save (Tiptap JSON), move, versions, public links and linked tickets.",
    match: top("docs", "spaces"),
  },
  { id: "forms", name: "Forms", what: "Forms, their questions, publishing, responses and tickets made from them.", match: top("forms") },
  {
    id: "analytics",
    name: "Analytics and dashboards",
    what: "Charts, exports, the home dashboard and custom dashboards.",
    match: top("analytics", "dashboard", "dashboards"),
  },
  {
    id: "people",
    name: "People and teams",
    what: "People, invites, teams, roles, time off and admin people tools.",
    match: (p) => top("people", "teams", "invites", "roles", "time-off")(p) || p.startsWith("/admin/people"),
  },
  {
    id: "notifications",
    name: "Notifications",
    what: "My notifications, notification channels (chat and webhooks) and email settings.",
    match: top("notifications", "channels", "email"),
  },
  { id: "files", name: "Files and media", what: "Files on tickets and docs, and the media library.", match: top("files", "media") },
  {
    id: "integrations",
    name: "Integrations and updates",
    what: "GitHub, Bitbucket and other connections; Workloop updates.",
    match: top("integrations", "updates"),
  },
  { id: "me", name: "Me", what: "My profile, layout, starred and recent items.", match: top("me", "profile") },
  {
    id: "admin",
    name: "Workspace settings",
    what: "Workspace settings, usage statistics, client portal, activity log and storage.",
    match: top("settings", "admin", "usage", "portal"),
  },
];

export function groupOf(path: string): ApiGroup | null {
  return API_GROUPS.find((g) => g.match(path)) ?? null;
}

/** The first sentence of a route's description: enough to pick it; the full text comes with its inputs. */
export function firstSentence(doc: string): string {
  const m = /^(.+?[.!?])(\s|$)/.exec(doc);
  return (m ? m[1]! : doc).slice(0, 240);
}

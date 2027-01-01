/**
 * Role permissions. The same lists live in the database (app.ws_perms_allowed /
 * app.project_perms_allowed in 20261222170000_roles.sql), which is where they are
 * enforced; tests/api/roles.test.ts checks that both agree.
 */
export type RoleScope = "workspace" | "project";
export type WorkspaceBase = "owner" | "admin" | "member" | "guest";
export type ProjectBase = "admin" | "member" | "viewer";

export type PermissionInfo = { key: string; label: string; hint: string; area: string };

export const WORKSPACE_PERMISSIONS: PermissionInfo[] = [
  { key: "projects.create", label: "Create projects", hint: "Start new projects.", area: "Projects and docs" },
  { key: "spaces.create", label: "Create docs spaces", hint: "Start new docs spaces.", area: "Projects and docs" },
  { key: "forms.create", label: "Create forms", hint: "Make forms and see their responses.", area: "Projects and docs" },
  { key: "dashboard.view", label: "See the dashboard", hint: "Workload and progress across projects.", area: "Projects and docs" },
  { key: "analytics.people_teams", label: "See people analytics: teams they lead", hint: "Numbers for people in teams where they're a lead.", area: "Analytics" },
  { key: "analytics.people_projects", label: "See people analytics: projects they lead", hint: "Numbers for people in projects where they're the lead.", area: "Analytics" },
  { key: "analytics.people_all", label: "See people analytics: everyone", hint: "Numbers for everyone in the workspace.", area: "Analytics" },
  { key: "dashboards.share", label: "Share dashboards", hint: "Share a dashboard with teams or the whole workspace.", area: "Analytics" },
  { key: "analytics.export", label: "Export analytics", hint: "Download dashboard widgets as CSV files.", area: "Analytics" },
  { key: "people.manage", label: "Manage people and roles", hint: "Invite people, change roles, turn accounts off, edit roles.", area: "People" },
  { key: "teams.manage", label: "Manage teams", hint: "Create teams and change who's in them.", area: "People" },
  { key: "settings.manage", label: "Change workspace settings", hint: "Name, logo, security, history and updates.", area: "Workspace" },
  { key: "activity.view", label: "See workspace activity", hint: "The full activity log.", area: "Workspace" },
  { key: "media.manage", label: "Manage the media library", hint: "See and delete uploaded files.", area: "Workspace" },
  { key: "ai.use", label: "Use the AI connection", hint: "Make personal tokens for Claude and other AI tools.", area: "AI connection" },
  { key: "ai.manage", label: "Manage the AI connection", hint: "Turn it on or off and set read-only mode.", area: "AI connection" },
];

export const PROJECT_PERMISSIONS: PermissionInfo[] = [
  { key: "tickets.create", label: "Create tickets", hint: "", area: "Tickets" },
  { key: "tickets.edit", label: "Edit any ticket", hint: "Title, description, fields, labels and more.", area: "Tickets" },
  { key: "tickets.edit_own", label: "Edit their own tickets", hint: "Tickets they created.", area: "Tickets" },
  { key: "tickets.transition", label: "Change status", hint: "Move tickets across the board.", area: "Tickets" },
  { key: "tickets.assign", label: "Assign tickets", hint: "", area: "Tickets" },
  { key: "tickets.delete", label: "Delete tickets", hint: "Their own; project admins any.", area: "Tickets" },
  { key: "comments.add", label: "Comment", hint: "", area: "Tickets" },
  { key: "sprints.manage", label: "Manage sprints", hint: "Create, start and complete sprints.", area: "Planning" },
  { key: "milestones.manage", label: "Manage milestones", hint: "", area: "Planning" },
  { key: "project.settings", label: "Change project settings", hint: "Details, workflow, types, fields and labels.", area: "Project" },
  { key: "project.members", label: "Manage members", hint: "Add people and teams, change their roles.", area: "Project" },
  { key: "project.integrations", label: "Manage integrations", hint: "GitHub, Bitbucket and the client portal.", area: "Project" },
  { key: "automations.manage", label: "Manage automations", hint: "Create, change and turn on the project's flows.", area: "Project" },
];

const ALL_WS = WORKSPACE_PERMISSIONS.map((p) => p.key);
const ALL_PROJECT = PROJECT_PERMISSIONS.map((p) => p.key);

/** What each access level may hold (a role's permissions can only narrow this). */
export const ALLOWED: { workspace: Record<WorkspaceBase, string[]>; project: Record<ProjectBase, string[]> } = {
  workspace: {
    owner: ALL_WS,
    admin: ALL_WS,
    member: [
      "projects.create", "spaces.create", "forms.create", "dashboard.view", "ai.use",
      "analytics.people_teams", "analytics.people_projects", "analytics.people_all", "dashboards.share", "analytics.export",
    ],
    guest: ["ai.use"],
  },
  project: {
    admin: ALL_PROJECT,
    member: ALL_PROJECT.filter((k) => !k.startsWith("project.")),
    viewer: ["comments.add"],
  },
};

/** People analytics, sharing (WL-17) and export (WL-23). Members can hold them, but only through a custom role. */
export const ANALYTICS_PERMISSIONS = ["analytics.people_teams", "analytics.people_projects", "analytics.people_all", "dashboards.share", "analytics.export"];

/** What the built-in Member role holds: everything a member may have except analytics. */
export const MEMBER_DEFAULT = ALLOWED.workspace.member.filter((k) => !ANALYTICS_PERMISSIONS.includes(k));

export const BASE_LABEL: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
  guest: "Guest",
  viewer: "Viewer",
};
export const BASE_HINT = {
  workspace: {
    admin: "Admin pages and full access to every project.",
    member: "Works in projects and docs.",
    guest: "Only the projects they're added to.",
  } as Record<string, string>,
  project: {
    admin: "Everything in the project.",
    member: "Works on tickets and plans.",
    viewer: "Reads and comments.",
  } as Record<string, string>,
};

export type Role = {
  id: string;
  scope: RoleScope;
  key: string | null;
  name: string;
  description: string;
  base: string;
  permissions: string[];
  is_system: boolean;
  position: number;
  version: number;
};
export const ROLE_SELECT = "id,scope,key,name,description,base,permissions,is_system,position,version";

"use client";

import { useQuery } from "@tanstack/react-query";
import { get } from "@/lib/client/api";
import type { Enum } from "@/lib/client/types";

export const sk = {
  settings: ["settings"] as const,
  people: ["admin-people"] as const,
  teams: ["teams"] as const,
  invites: ["invites"] as const,
  updates: ["updates"] as const,
  updateLink: ["updates", "github"] as const,
  profile: ["profile"] as const,
  mfa: ["mfa"] as const,
  recoveryCodes: ["recovery-codes"] as const,
  activity: (f: Record<string, string | undefined>) => ["admin-activity", f] as const,
};

export type WorkspaceSettings = {
  name: string;
  logo_path: string | null;
  week_start: number;
  date_format: string;
  require_mfa: boolean;
  onboarded: boolean;
  installed_version: string | null;
  skipped_version: string | null;
  default_sprint_days: number;
  default_point_scale: number[];
  record_history: boolean;
  site_url: string | null;
  latest_version: string | null;
  latest_checked_at: string | null;
  latest_url: string | null;
  latest_security: boolean;
  version: number;
  updated_at: string;
};

export type AdminPerson = {
  user_id: string;
  email: string;
  display_name: string;
  avatar_path: string | null;
  workspace_role: Enum<"workspace_role">;
  role_id: string | null;
  /** Members: every workspace project, or only selected ones. */
  project_access?: "all" | "selected";
  deactivated_at: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  mfa_enabled: boolean;
  team_count: number;
  version: number;
};

export type TeamMember = { user_id: string; display_name: string; email: string; avatar_path: string | null; is_lead: boolean };
export type Team = { id: string; name: string; description: string | null; version: number; created_at: string; members: TeamMember[]; project_count: number };

export type Invite = {
  id: string;
  email: string | null;
  role: Enum<"workspace_role">;
  project_ids: string[];
  project_role: Enum<"project_role">;
  expires_at: string;
  accepted_at: string | null;
  accepted_by: string | null;
  revoked_at: string | null;
  created_by: string;
  created_at: string;
  status: "pending" | "accepted" | "revoked" | "expired";
};

export type UpdateInfo = {
  current: string;
  latest: string | null;
  available: boolean;
  security: boolean;
  notes: string | null;
  url: string | null;
  checkedAt: string;
  skipped: string | null;
  hidden: boolean;
  releasesRepo: string;
  deployRepo: string | null;
  actionsUrl: string | null;
  /** GitHub is connected, so Update starts the workflow from Workloop. */
  oneClick?: boolean;
};

export type UpdateRun = { id: number | null; version: string | null; url: string | null; startedAt: string | null; status: string | null; conclusion: string | null };

export type UpdateLink = {
  repo: string | null;
  detectedRepo: string | null;
  tokenHint: string | null;
  connected: boolean;
  autoUpdate: boolean;
  connectedAt: string | null;
  run: UpdateRun | null;
  tokenUrl: string;
  /** Set right after connecting when Workloop added the "Update Workloop" workflow file. */
  addedWorkflow?: boolean;
};

export type Profile = {
  user_id: string;
  email: string;
  display_name: string;
  avatar_path: string | null;
  time_zone: string;
  date_format: string | null;
  workspace_role: Enum<"workspace_role">;
  version: number;
};

export type ActivityEntry = {
  id: string;
  created_at: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  actor_label?: string | null;
  actor_detail?: string | null;
  actor: { user_id: string; display_name: string; avatar_path: string | null } | null;
  project: { id: string; key: string; name: string } | null;
  item: { id: string; number: number; title: string } | null;
  label: string | null;
  subject: string | null;
};

export function useWorkspaceSettings(enabled = true) {
  return useQuery({ queryKey: sk.settings, queryFn: ({ signal }) => get<{ settings: WorkspaceSettings }>("/settings", signal).then((r) => r.settings), enabled });
}
export function useAdminPeople(enabled = true) {
  return useQuery({ queryKey: sk.people, queryFn: ({ signal }) => get<{ people: AdminPerson[] }>("/admin/people", signal).then((r) => r.people), enabled });
}
export function useTeams(enabled = true) {
  return useQuery({ queryKey: sk.teams, queryFn: ({ signal }) => get<{ teams: Team[] }>("/teams", signal).then((r) => r.teams), enabled });
}
export function useInvites(enabled = true) {
  return useQuery({ queryKey: sk.invites, queryFn: ({ signal }) => get<{ invites: Invite[] }>("/invites", signal).then((r) => r.invites), enabled });
}
export function useUpdates(enabled = true) {
  return useQuery({
    queryKey: sk.updates,
    queryFn: ({ signal }) => get<UpdateInfo>("/updates", signal),
    enabled,
    staleTime: 60 * 60_000,
    retry: false,
  });
}
export function useUpdateLink(enabled = true) {
  return useQuery({ queryKey: sk.updateLink, queryFn: ({ signal }) => get<UpdateLink>("/updates/github", signal), enabled, retry: false });
}
export function useProfile() {
  return useQuery({ queryKey: sk.profile, queryFn: ({ signal }) => get<{ profile: Profile }>("/profile", signal).then((r) => r.profile) });
}

export type RecoveryCodesState = { total: number; remaining: number; createdAt: string | null };

/** How many of my recovery codes are left (WL-74). */
export function useRecoveryCodes() {
  return useQuery({ queryKey: sk.recoveryCodes, queryFn: ({ signal }) => get<RecoveryCodesState>("/profile/recovery-codes", signal) });
}

export const ROLE_LABEL: Record<Enum<"workspace_role">, string> = { owner: "Owner", admin: "Admin", member: "Member", guest: "Guest" };
export const ROLE_HINT: Record<Enum<"workspace_role">, string> = {
  owner: "Everything, including ownership and the two-step rule",
  admin: "Manage people, teams, settings and all projects",
  member: "Create projects and spaces, work in projects they can see",
  guest: "Only the projects they're invited to",
};

export const DATE_FORMATS = ["MMM d, yyyy", "d MMM yyyy", "dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd"] as const;
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

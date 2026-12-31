import type { ActivityEntry } from "./hooks";

const NOUN: Record<string, string> = {
  work_items: "ticket",
  comments: "comment",
  projects: "project",
  project_members: "project access",
  project_key_aliases: "project key",
  teams: "team",
  team_members: "team membership",
  profiles: "person",
  invites: "invite",
  workspace_settings: "workspace settings",
  docs: "doc",
  spaces: "space",
  space_members: "space access",
  doc_links: "doc link",
  sprints: "sprint",
  milestones: "milestone",
  statuses: "status",
  work_item_types: "ticket type",
  labels: "label",
  work_item_labels: "ticket label",
  project_components: "component",
  work_item_components: "ticket component",
  custom_fields: "custom field",
  work_item_links: "ticket link",
  attachments: "file",
  app_sessions: "phone",
  oauth_grants: "connected app",
  recovery_codes: "recovery codes",
};

export const ENTITY_FILTERS = [
  { value: "work_items", label: "Tickets" },
  { value: "comments", label: "Comments" },
  { value: "projects", label: "Projects" },
  { value: "project_members", label: "Project access" },
  { value: "sprints", label: "Sprints" },
  { value: "milestones", label: "Milestones" },
  { value: "docs", label: "Docs" },
  { value: "spaces", label: "Spaces" },
  { value: "attachments", label: "Files" },
  { value: "profiles", label: "People" },
  { value: "invites", label: "Invites" },
  { value: "teams", label: "Teams" },
  { value: "team_members", label: "Team membership" },
  { value: "app_sessions", label: "Phones" },
  { value: "oauth_grants", label: "Connected AI apps" },
  { value: "recovery_codes", label: "Recovery codes" },
  { value: "workspace_settings", label: "Workspace settings" },
];

const FIELD: Record<string, string> = {
  status_id: "status",
  assignee_id: "assignee",
  reporter_id: "reporter",
  sprint_id: "sprint",
  milestone_id: "milestone",
  parent_id: "parent",
  type_id: "type",
  lead_id: "lead",
  due_date: "due date",
  start_date: "start date",
  story_points: "estimate",
  workspace_role: "role",
  display_name: "name",
  avatar_path: "picture",
  logo_path: "logo",
  week_start: "week start",
  date_format: "date format",
  default_sprint_days: "default sprint length",
  default_point_scale: "default point scale",
  require_mfa: "two-step rule",
  record_history: "history",
  skipped_version: "skipped update",
  time_zone: "time zone",
  revoked_at: "revoked",
  accepted_at: "accepted",
};

export function entityNoun(t: string) {
  return NOUN[t] ?? t.replace(/_/g, " ").replace(/s$/, "");
}

function fieldName(k: string) {
  return FIELD[k] ?? k.replace(/_id$/, "").replace(/_at$/, "").replace(/_/g, " ");
}

/** A short readable sentence for one activity row (actor is rendered separately). */
export function describeActivity(e: ActivityEntry): { verb: string; target: string | null } {
  const target = e.item ? (e.project ? `${e.project.key}-${e.item.number} ${e.item.title}` : e.item.title) : e.label;
  const after = e.after ?? {};
  const fields = (e.summary ?? "").split(",").filter(Boolean);
  const noun = entityNoun(e.entity_type);

  if (e.entity_type === "workspace_settings" && e.action === "update") {
    if ("record_history" in after) return { verb: after.record_history ? "turned history on" : "turned history off", target: null };
    if ("require_mfa" in after) return { verb: after.require_mfa ? "required two-step sign-in for everyone" : "made two-step sign-in optional", target: null };
    if ("onboarded" in after && fields.length === 1) return { verb: "finished workspace setup", target: null };
    return { verb: `changed ${fields.map(fieldName).join(", ")} in workspace settings`, target: null };
  }
  if (e.entity_type === "profiles" && e.action === "update") {
    if ("workspace_role" in after) return { verb: `changed the role of ${target ?? "someone"} to ${String(after.workspace_role)}`, target: null };
    if ("deactivated_at" in after) return { verb: after.deactivated_at ? `deactivated ${target ?? "someone"}` : `reactivated ${target ?? "someone"}`, target: null };
  }
  if (e.entity_type === "profiles" && e.action === "insert") return { verb: "joined the workspace", target: null };
  if (e.entity_type === "invites" && e.action === "insert") return { verb: `created a${after.role === "admin" ? "n" : ""} ${String(after.role ?? "")} invite`, target: (after.email as string) ?? null };
  if (e.entity_type === "invites" && e.action === "update" && "revoked_at" in after) return { verb: "revoked an invite", target: null };
  if (e.entity_type === "invites" && e.action === "update" && ("accepted_at" in after || "accepted_by" in after)) return { verb: "invite was accepted", target: null };
  if ((e.entity_type === "project_members" || e.entity_type === "space_members" || e.entity_type === "team_members") && e.subject) {
    const where = e.entity_type === "team_members" ? `team ${e.label ?? ""}`.trim() : (e.project?.name ?? "a space");
    if (e.action === "insert") return { verb: `added ${e.subject} to ${where}`, target: null };
    if (e.action === "delete") return { verb: `removed ${e.subject} from ${where}`, target: null };
    if ("role" in after) return { verb: `made ${e.subject} ${String(after.role)} in ${where}`, target: null };
  }
  if (e.entity_type === "app_sessions") {
    if (e.action === "insert") return { verb: "signed in on a phone", target: e.label };
    if (e.action === "handoff") return { verb: "opened a page in the phone app's editor on", target: e.label };
    const why: Record<string, string> = {
      removed: "removed a phone",
      signed_out: "signed out on a phone",
      sign_out_everywhere: "signed out everywhere, including a phone",
      password_changed: "changed their password, which signed out a phone",
      deactivated: "turned off an account, which signed out its phone",
      replaced: "signed in on too many phones, so the oldest one was signed out",
    };
    return { verb: why[String(after.reason ?? "")] ?? "signed out a phone", target: e.label };
  }
  if (e.entity_type === "oauth_grants") {
    if (e.action === "insert") return { verb: "connected an AI app", target: e.label };
    const why: Record<string, string> = {
      removed: "removed an AI app",
      app_revoked: "disconnected an AI app from the app itself",
      sign_out_everywhere: "signed out everywhere, which disconnected an AI app",
      password_changed: "changed their password, which disconnected an AI app",
      deactivated: "turned off an account, which disconnected its AI app",
    };
    return { verb: why[String(after.reason ?? "")] ?? "disconnected an AI app", target: e.label };
  }
  if (e.entity_type === "recovery_codes") {
    if (e.summary === "password_reset_with_recovery_code") return { verb: "reset their password with a recovery code, which signed them out everywhere", target: null };
    return { verb: "made new recovery codes", target: null };
  }
  if (e.entity_type === "comments") {
    if (e.action === "insert") return { verb: "commented on", target };
    if (e.action === "trash") return { verb: "deleted a comment on", target };
    return { verb: "edited a comment on", target };
  }
  switch (e.action) {
    case "insert":
      return { verb: `created ${noun}`, target };
    case "delete":
      return { verb: `deleted ${noun}`, target };
    case "trash":
      return { verb: `moved ${noun} to trash`, target };
    case "restore":
      return { verb: `restored ${noun}`, target };
    default:
      return { verb: fields.length ? `changed ${fields.slice(0, 3).map(fieldName).join(", ")}${fields.length > 3 ? ` and ${fields.length - 3} more` : ""} on ${noun}` : `updated ${noun}`, target };
  }
}

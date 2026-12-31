import type { JSONContent } from "@tiptap/react";
import type { Enum, PersonLite } from "@/lib/client/types";

export type Priority = Enum<"priority">;
export type StatusCategory = Enum<"status_category">;

/** One ticket as lists and boards see it (GET /projects/:key/items, view work_item_list). */
export type ItemRow = {
  id: string;
  project_id: string;
  project_key: string;
  number: number;
  key: string;
  title: string;
  type_id: string;
  status_id: string;
  status_category: StatusCategory;
  priority: Priority;
  /** The project's own priority (name, icon, colour); `priority` is the level it counts as. */
  priority_id?: string | null;
  assignee_id: string | null;
  reporter_id: string | null;
  parent_id: string | null;
  sprint_id: string | null;
  milestone_id: string | null;
  story_points: number | null;
  /** Hours estimate (Workload can count by hours). */
  estimate_hours?: number | null;
  /** Set when a form made the ticket (Form badge, "From form" block). */
  form_id?: string | null;
  start_date: string | null;
  due_date: string | null;
  rank: string;
  is_blocked: boolean;
  pr_url: string | null;
  completed_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  label_ids: string[];
  /** Missing on rows cached before components existed. */
  component_ids?: string[];
  children: number;
  children_done: number;
  description?: JSONContent | null;
  /** Present on /my-work rows. */
  project_name?: string;
  project_color?: string | null;
  project_icon?: string | null;
};

export type Status = { id: string; name: string; category: StatusCategory; color: string | null; position: number; wip_limit: number | null };
export type ItemType = { id: string; name: string; icon: string; color: string | null; level: Enum<"type_level">; position: number; hidden: boolean };
export type Label = { id: string; name: string; color: string };
/** A part of the project (WL-28). */
export type Component = { id: string; name: string; description: string | null; lead_id: string | null; default_assignee_id: string | null };
export type Sprint = { id: string; name: string; state: Enum<"sprint_state">; start_at: string | null; end_at: string | null; goal: string | null };
export type Milestone = { id: string; name: string; state: Enum<"milestone_state">; target_date: string | null };
export type CustomField = { id: string; name: string; kind: Enum<"field_kind">; options: unknown; position: number };

export type ProjectMeta = {
  project: {
    id: string;
    key: string;
    name: string;
    icon: string | null;
    color: string | null;
    method: Enum<"project_method">;
    estimate_type: Enum<"estimate_type">;
    point_scale: number[];
    visibility: Enum<"visibility">;
    archived_at: string | null;
    my_role: Enum<"project_role"> | null;
  };
  statuses: Status[];
  types: ItemType[];
  labels: Label[];
  /** Missing in data cached before components existed. */
  components?: Component[];
  sprints: Sprint[];
  milestones: Milestone[];
  custom_fields: CustomField[];
};

export type LinkKind = "blocks" | "blocked_by" | "relates" | "duplicates" | "duplicated_by";
export type ItemLink = {
  id: string;
  kind: LinkKind;
  created_at: string;
  item: { id: string; number: number; key: string; project_key: string | null; title: string; status_id: string; status: { name: string; category: StatusCategory; color: string | null } | null; deleted_at: string | null };
};

export type Comment = {
  id: string;
  body: JSONContent;
  author_id: string;
  /** Set on a reply: the top-level comment it belongs to. */
  parent_id: string | null;
  /** Set on a reply: the comment it answers (the top comment or another reply). */
  reply_to_id: string | null;
  edited_at: string | null;
  version: number;
  created_at: string;
  author: PersonLite | null;
};

export type Activity = {
  id: string;
  actor_id: string | null;
  /** Who acted when no person did, e.g. "github" for a push or pull request. */
  actor_label?: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  created_at: string;
};

export type Attachment = { id: string; file_name: string; size: number; mime: string; width: number | null; height: number | null; thumb_path: string | null; uploaded_by: string | null; created_at: string };
export type DocLink = { id: string; title: string; icon: string | null; space_id: string };

export type ItemDetail = {
  item: ItemRow & { description: JSONContent | null };
  project: ProjectMeta["project"];
  parent: { id: string; number: number; key: string; title: string; status_id: string; status_category: StatusCategory } | null;
  subtasks: ItemRow[];
  links: ItemLink[];
  watchers: PersonLite[];
  watching: boolean;
  attachments: Attachment[];
  docs: DocLink[];
  comments: Comment[];
  activity: Activity[];
  activity_has_more: boolean;
  custom_values: Record<string, unknown>;
};

/** Filters for useItems(); each maps 1:1 to a query param of GET /projects/:key/items. */
export type ItemFilters = {
  status?: string[];
  assignee?: string[];
  label?: string[];
  /** Component ids or "none". */
  component?: string[];
  priority?: Priority[];
  type?: string[];
  sprint?: string[];
  milestone?: string[];
  /** "any", "none" or form ids. */
  form?: string[];
  parent?: string;
  due_before?: string;
  due_after?: string;
  q?: string;
  /** WL-31: a WQL query; used instead of the other filters when the list is in WQL mode. */
  wql?: string;
  include_done?: boolean;
  sort?: "rank" | "updated" | "created" | "priority" | "due" | "number";
  dir?: "asc" | "desc";
  limit?: number;
  offset?: number;
};

/** Fields that PATCH /items/:id accepts. */
export type ItemPatch = Partial<
  Pick<
    ItemRow,
    | "title"
    | "type_id"
    | "status_id"
    | "priority"
    | "priority_id"
    | "assignee_id"
    | "parent_id"
    | "sprint_id"
    | "milestone_id"
    | "story_points"
    | "estimate_hours"
    | "start_date"
    | "due_date"
    | "is_blocked"
    | "pr_url"
    | "rank"
    | "label_ids"
    | "component_ids"
  >
> & { description?: JSONContent | null; custom_fields?: Record<string, unknown> };

export type Notification = {
  id: string;
  kind: string;
  entity_type: string;
  entity_id: string;
  title: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_avatar_path: string | null;
  read_at: string | null;
  created_at: string;
  project_key: string | null;
  item_number: number | null;
  item_title: string | null;
  doc_space_id: string | null;
  /** For "watched_changed": what changed ("title", "description", "status", "deleted", "restored"). */
  changes?: string[] | null;
};

export type SavedView = {
  id: string;
  project_id: string;
  owner_id: string;
  name: string;
  shared: boolean;
  view_type: "list" | "board" | "timeline";
  filters: Record<string, unknown>;
  columns: unknown[];
  version: number;
};

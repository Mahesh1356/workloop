import type { Enum } from "@/lib/client/types";

export type Role = Enum<"project_role"> | null;

export type PlanningProject = {
  id: string;
  key: string;
  name: string;
  icon: string | null;
  color: string | null;
  method: Enum<"project_method">;
  estimate_type: Enum<"estimate_type">;
  point_scale: number[];
  sprint_days: number;
  my_role: Role;
};

export type StatusMeta = {
  id: string;
  name: string;
  category: Enum<"status_category">;
  color: string | null;
  position: number;
  wip_limit: number | null;
};
export type TypeMeta = { id: string; name: string; icon: string; color: string | null; level: Enum<"type_level">; hidden: boolean };
export type LabelMeta = { id: string; name: string; color: string };
export type ComponentMeta = { id: string; name: string };
export type PersonMini = { user_id: string; display_name: string; avatar_path: string | null };

export type Card = {
  id: string;
  number: number;
  key: string;
  title: string;
  status_id: string;
  category: Enum<"status_category">;
  priority: Enum<"priority">;
  priority_id?: string | null;
  assignee_id: string | null;
  story_points: number | null;
  type_id: string;
  labels: string[];
  components?: string[];
  start_date: string | null;
  due_date: string | null;
  is_blocked: boolean;
  rank: string;
  parent_id: string | null;
  version: number;
  sprint_id: string | null;
  milestone_id: string | null;
  completed_at: string | null;
  children: number;
  children_done: number;
  /** Set when a form made the ticket. */
  form_id?: string | null;
  /** The parent ticket, when there is one the viewer can see. */
  parent?: { id: string; key: string; title: string } | null;
};

export type SprintRow = {
  id: string;
  project_id: string;
  name: string;
  goal: string | null;
  start_at: string | null;
  end_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  state: Enum<"sprint_state">;
  capacity_points: number | null;
  version: number;
  created_at: string;
  updated_at: string;
};

export type SprintWithTotals = SprintRow & { count: number; done_count: number; points_total: number; points_done: number };

export type Meta = { statuses: StatusMeta[]; types: TypeMeta[]; labels: LabelMeta[]; components?: ComponentMeta[] };

export type BoardData = Meta & {
  project: PlanningProject;
  scope: "sprint" | "all" | "backlog" | "none";
  items: Card[];
  status_counts: Record<string, number>;
  totals: { count: number; done_count: number; points_total: number; points_done: number };
  people: PersonMini[];
  sprint: SprintWithTotals | null;
  active_sprint: SprintWithTotals | null;
  sprints: Pick<SprintRow, "id" | "name" | "state" | "start_at" | "end_at">[];
};

export type BacklogSprint = SprintWithTotals & { items: Card[] };
export type BacklogData = Meta & { project: PlanningProject; sprints: BacklogSprint[]; backlog: Card[]; people: PersonMini[] };

export type Velocity = { id: string; name: string; completed_at: string; committed: number; completed: number };
export type SprintsData = { project: PlanningProject & { archived_at: string | null }; sprints: SprintWithTotals[]; velocity: Velocity[] };

export type BurndownDay = { day: string; ideal: number; remaining: number | null; done: number | null; total: number | null };
export type BurndownData = {
  sprint: SprintRow;
  start_day: string;
  end_day: string;
  ideal: { start: number; end: number };
  totals: { count: number; done_count: number; points_total: number; points_done: number; points_remaining: number };
  days: BurndownDay[];
  snapshots: { day: string; remaining_points: number; done_points: number; total_points: number }[];
  velocity: Velocity[];
};

export type MilestoneRow = {
  id: string;
  project_id: string;
  name: string;
  description: string | null;
  target_date: string | null;
  state: Enum<"milestone_state">;
  version: number;
  created_at: string;
  updated_at: string;
  total: number;
  done: number;
  points_total: number;
  points_done: number;
  epics: { id: string; number: number; title: string; key: string }[];
};

export type EpicRollup = {
  id: string;
  number: number;
  key: string;
  title: string;
  status_id: string;
  category: Enum<"status_category">;
  milestone_id: string | null;
  children: number;
  children_done: number;
  points_total: number;
  points_done: number;
  due_date: string | null;
};

export type MilestoneDetail = MilestoneRow & {
  project: { id: string; key: string; name: string; my_role: Role };
  epic_rollups: EpicRollup[];
  tickets: Record<"todo" | "in_progress" | "done", Card[]>;
};

export type MilestonesData = { project: PlanningProject; milestones: MilestoneRow[] };

export type BoardFilters = {
  assignees: string[]; // user ids or "none"
  labels: string[];
  components?: string[];
  priorities: Enum<"priority">[];
  types: string[];
  q: string;
  blocked: boolean;
  /** Only tickets a form made (filtered in the browser). */
  fromForm?: boolean;
};

export const emptyFilters: BoardFilters = { assignees: [], labels: [], components: [], priorities: [], types: [], q: "", blocked: false, fromForm: false };

export function canEdit(role: Role | undefined) {
  return role === "admin" || role === "member";
}

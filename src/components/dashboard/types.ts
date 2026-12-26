export type Health = "on_track" | "at_risk" | "slipping";

export type ProjectHealth = {
  project: { id: string; key: string; name: string; icon: string | null; color: string | null };
  health: Health;
  basis: "milestone" | "overdue";
  reason: string;
  pace: number;
  projected: string | null;
  open: number;
  overdue: number;
  open_points: number;
  total: number;
  done: number;
  milestone: { name: string; target_date: string; remaining: number; total: number } | null;
};

export type WorkloadRow = {
  user_id: string;
  display_name: string;
  avatar_path: string | null;
  open: number;
  overdue: number;
  in_progress: number;
  in_review: number;
  open_points: number;
  done: number;
  done_prev: number;
  avg_days_in_progress: number | null;
  avg_days_in_review: number | null;
};

export type Throughput = {
  from: string;
  to: string;
  weeks: { week: string; done: number; created: number }[];
  totals: { done: number; done_prev: number; created: number; open: number; overdue: number; avg_cycle_days: number | null };
};

export type OverdueItem = {
  id: string;
  key: string;
  project_key: string;
  number: number;
  title: string;
  due_date: string;
  days_overdue: number;
  priority: "none" | "low" | "medium" | "high" | "urgent";
  status_name: string;
  status_color: string | null;
  assignee_id: string | null;
  assignee_name: string | null;
  assignee_avatar: string | null;
};
export type Overdue = { total: number; items: OverdueItem[] };

export type MyDashboard = { workload: WorkloadRow | null; throughput: Throughput; overdue: Overdue };

export type DashFilters = { project?: string; person?: string; from: string; to: string };

/** Whose numbers the viewer may see: only their own, teams or projects they lead, or everyone. */
export type DashPeople = {
  scope: "me" | "some" | "everyone";
  people: { user_id: string; display_name: string; avatar_path: string | null }[];
};

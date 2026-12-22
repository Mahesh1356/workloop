export type PortalTicket = { title: string; type: string; type_icon: string | null; type_color: string | null };
export type PortalData = {
  project: { key: string; name: string; icon: string | null; color: string | null };
  progress: { total: number; done: number; in_progress: number; updated_at: string | null };
  milestones: { name: string; target_date: string | null; state: "open" | "done"; total: number; done: number; overdue: boolean }[];
  shipped: (PortalTicket & { completed_on: string })[];
  next_source: "sprint" | "backlog";
  sprint: { name: string; ends_on: string | null } | null;
  next: (PortalTicket & { started: boolean })[];
};
export type PortalList = {
  projects: { key: string; name: string; icon: string | null; color: string | null; total: number; done: number }[];
  portal_only: boolean;
};

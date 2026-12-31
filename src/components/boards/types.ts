import type { Card, LabelMeta, PersonMini, TypeMeta } from "@/components/planning/types";
import type { CustomColumn, StatusCategory } from "@/lib/shared/combined-board";

export type Shares = { everyone: boolean; teams: string[]; people: string[] };

export type BoardRow = {
  id: string;
  owner_id: string;
  project_id: string | null;
  name: string;
  wql: string;
  columns: CustomColumn[] | null;
  swimlane: "none" | "project" | "assignee";
  version: number;
  created_at: string;
  updated_at: string;
  /** Project keys the board's query names, for its tags in menus. */
  project_keys?: string[];
  mine: boolean;
  shares: Shares | null;
  owner: PersonMini | null;
};

export type BoardStatus = {
  id: string;
  project_id: string;
  name: string;
  category: StatusCategory;
  color: string | null;
  position: number;
  wip_limit: number | null;
};
export type BoardProject = { id: string; key: string; name: string; icon: string | null; color: string | null };
export type BoardCard = Card & { project_id: string };

export type CombinedBoardData = {
  board: BoardRow;
  wql_error: { message: string; details: { start?: number; end?: number } | null } | null;
  items: BoardCard[];
  total: number;
  truncated: boolean;
  statuses: BoardStatus[];
  projects: BoardProject[];
  types: (TypeMeta & { project_id: string })[];
  labels: (LabelMeta & { project_id: string })[];
  people: PersonMini[];
};

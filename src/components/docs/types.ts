import type { JSONContent } from "@tiptap/react";

export type SpaceRole = "admin" | "member" | "viewer";
export type Visibility = "workspace" | "private";

export type SpaceOverviewRow = {
  id: string;
  name: string;
  icon: string | null;
  description: string | null;
  visibility: Visibility;
  archived_at: string | null;
  deleted_at: string | null;
  version: number;
  updated_at: string;
  my_role: SpaceRole | null;
  doc_count: number;
  member_count: number;
  last_edited_at: string | null;
};

export type SpaceMember = {
  id: string;
  role: SpaceRole;
  version: number;
  user_id: string | null;
  team_id: string | null;
  user: { user_id: string; display_name: string; email: string; avatar_path: string | null; workspace_role: string } | null;
  team: { id: string; name: string } | null;
};

export type TreeDoc = {
  id: string;
  parent_id: string | null;
  title: string;
  icon: string | null;
  position: string;
  version: number;
  updated_at: string;
  is_public: boolean;
};

export type TrashDoc = { id: string; title: string; icon: string | null; deleted_at: string; version: number };

export type SpaceDetail = {
  space: {
    id: string;
    name: string;
    icon: string | null;
    description: string | null;
    visibility: Visibility;
    archived_at: string | null;
    deleted_at: string | null;
    version: number;
    created_by: string | null;
    updated_at: string;
  };
  my_role: SpaceRole;
  members: SpaceMember[];
  docs: TreeDoc[];
  trash: TrashDoc[];
};

export type DocLink = {
  work_item_id: string;
  key: string;
  title: string;
  project_key: string;
  number: number;
  status: { name: string | null; color: string | null; category: string | null } | null;
  priority: string | null;
};

export type DocDetail = {
  doc: {
    id: string;
    space_id: string;
    parent_id: string | null;
    title: string;
    icon: string | null;
    content: JSONContent | null;
    position: string;
    version: number;
    deleted_at: string | null;
    created_at: string;
    updated_at: string;
    created_by: string | null;
    updated_by: string | null;
  };
  ydoc_state: string | null;
  my_role: SpaceRole;
  space: { id: string; name: string; icon: string | null; archived_at: string | null };
  path: { id: string; title: string; icon: string | null }[];
  updated_by_user: { user_id: string; display_name: string; avatar_path: string | null } | null;
  public: { enabled: boolean; enabled_at: string | null; expires_at: string | null; expired: boolean };
  links: DocLink[];
};

export type DocVersion = {
  id: string;
  title: string;
  name: string | null;
  created_at: string;
  updated_at: string;
  restored_from: string | null;
  author_id: string | null;
  author: { user_id: string; display_name: string; avatar_path: string | null } | null;
};

export type RecentDoc = {
  id: string;
  title: string;
  icon: string | null;
  space_id: string;
  updated_at: string;
  space: { name: string; icon: string | null };
};

export type SaveResponse = {
  version: number;
  snapshot: "new" | "updated" | "none";
  notified: number;
  updated_at: string;
  merged_from_server: boolean;
  missing: string | null;
  state_vector: string;
};

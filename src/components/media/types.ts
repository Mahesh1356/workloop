import type { MediaKind } from "@/lib/shared/file-rules";

export type UsedIn = {
  type: "ticket" | "doc";
  via: "parent" | "link";
  id: string;
  link_id?: string;
  title: string;
  key?: string;
  project_key?: string;
  number?: number;
  space_id?: string;
  /** The doc's space, shown before its title ("Engineering › Release notes"). */
  space_name?: string | null;
  trashed: boolean;
};

export type MediaItem = {
  id: string;
  file_name: string;
  size: number;
  mime: string;
  kind: MediaKind;
  width: number | null;
  height: number | null;
  has_thumb: boolean;
  note: string | null;
  deleted_at: string | null;
  created_at: string;
  uploaded_by: string | null;
  uploader_name: string | null;
  uploader_avatar: string | null;
  deleted_by_name: string | null;
  used_in: UsedIn[];
  in_use: boolean;
  work_item_id: string | null;
  doc_id: string | null;
};

export type MediaPage = { items: MediaItem[]; total: number; total_bytes: number };

export type MediaFilters = {
  scope: "all" | "mine";
  kind?: string;
  min_size?: number;
  project_id?: string;
  unused?: boolean;
  from?: string;
  to?: string;
  q?: string;
  status: "active" | "deleted" | "all";
  sort: "created_at" | "size" | "name";
  dir: "asc" | "desc";
};

export type StorageStats = {
  database_bytes: number;
  storage_bytes: number;
  storage_objects: number;
  tables: { name: string; bytes: number; rows: number }[];
  attachments: { ready: number; pending: number; removed: number; image_bytes: number; file_bytes: number; images: number; avg_image_bytes: number };
  limits: { database_bytes: number; storage_bytes: number; file_bytes: number };
  plan: string;
};

/** A file shown in a ticket's or doc's attachment list. */
export type AttachedFile = {
  id: string;
  file_name: string;
  size: number;
  mime: string;
  width: number | null;
  height: number | null;
  thumb_path: string | null;
  note: string | null;
  deleted_at: string | null;
  uploaded_by: string | null;
  created_at: string;
  link_id?: string;
};

export function usedInHref(u: UsedIn): string {
  return u.type === "ticket" ? `/p/${u.project_key}/items/${u.number}` : `/docs/${u.space_id}/${u.id}`;
}

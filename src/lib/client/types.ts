import type { Database } from "@/lib/db/types";

type T = Database["public"]["Tables"];
export type Row<K extends keyof T> = T[K]["Row"];
export type Enum<K extends keyof Database["public"]["Enums"]> = Database["public"]["Enums"][K];

export type Me = {
  user: {
    user_id: string;
    email: string;
    display_name: string;
    avatar_path: string | null;
    time_zone: string;
    date_format: string | null;
    workspace_role: Enum<"workspace_role">;
    role_id: string | null;
    role: { name: string } | null;
    aal: "aal1" | "aal2";
    hasMfa: boolean;
    /** Unused recovery codes, or null when unknown (WL-74). */
    recoveryCodesLeft?: number | null;
    viaLink?: boolean;
  };
  workspace: Pick<Row<"workspace_settings">, "name" | "logo_path" | "week_start" | "date_format" | "require_mfa" | "onboarded" | "installed_version" | "skipped_version" | "default_sprint_days" | "default_point_scale" | "usage_stats_enabled">;
  unreadNotifications: number;
  /** Workspace permissions from the person's role. */
  permissions: string[];
  /** Where Workloop's links point: the custom domain when there is one; null means "the address you're on". */
  site_url?: string | null;
  /** Admins only: where Workloop's links point, and what set it. */
  site?: { url?: string; source: "env" | "vercel" | "saved" | "none" };
};

/** Project as returned by GET /api/v1/projects (with the caller's effective role). */
export type ProjectSummary = Pick<
  Row<"projects">,
  "id" | "key" | "name" | "icon" | "color" | "visibility" | "method" | "estimate_type" | "point_scale" | "sprint_days" | "lead_id" | "description" | "archived_at" | "version" | "updated_at"
> & { my_role: Enum<"project_role"> | null };

export type SpaceSummary = Pick<Row<"spaces">, "id" | "name" | "icon" | "visibility" | "description" | "version" | "updated_at"> & {
  my_role: Enum<"project_role"> | null;
};

export type PersonLite = { user_id: string; display_name: string; email: string; avatar_path: string | null; workspace_role?: Enum<"workspace_role"> };

/** GET /projects/:key/items */
export type ItemListResponse<Row> = { items: Row[]; total: number };
/** GET /notifications (one page) */
export type NotificationsPage<N> = { notifications: N[]; has_more: boolean; unread: number };
/** The newer record a 409 version_conflict carries in error.details.current. */
export type VersionConflictCurrent = Record<string, unknown> & { version?: unknown; labels?: { label_id: string }[] };

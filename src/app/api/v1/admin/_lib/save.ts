import "server-only";
import type { Db } from "@/lib/server/supabase";
import type { Database } from "@/lib/db/types";
import { ApiError, fromDbError } from "@/lib/api/errors";

type Tables = Database["public"]["Tables"];

export const SETTINGS_SELECT =
  "name,logo_path,week_start,date_format,require_mfa,onboarded,installed_version,skipped_version,default_sprint_days,default_point_scale,record_history,site_url,latest_version,latest_checked_at,latest_url,latest_security,version,updated_at";

export const PROFILE_SELECT = "user_id,email,display_name,avatar_path,time_zone,date_format,workspace_role,deactivated_at,version,updated_at";

/** Versioned save of the single workspace_settings row (id = 1). */
export async function saveSettings(db: Db, version: number, patch: Tables["workspace_settings"]["Update"]) {
  const { data, error } = await db.from("workspace_settings").update(patch).eq("id", 1).eq("version", version).select(SETTINGS_SELECT).maybeSingle();
  if (error) throw fromDbError(error);
  if (data) return data;
  const { data: current } = await db.from("workspace_settings").select(SETTINGS_SELECT).eq("id", 1).maybeSingle();
  if (!current) throw new ApiError("not_found", "Workspace settings not found");
  if (current.version === version) throw new ApiError("forbidden", "You don't have permission to change this");
  throw new ApiError("version_conflict", "Someone else saved a newer version", { current });
}

/** Versioned save of a profile row (keyed by user_id). */
export async function saveProfile(db: Db, userId: string, version: number, patch: Tables["profiles"]["Update"]) {
  const { data, error } = await db.from("profiles").update(patch).eq("user_id", userId).eq("version", version).select(PROFILE_SELECT).maybeSingle();
  if (error) throw fromDbError(error);
  if (data) return data;
  const { data: current } = await db.from("profiles").select(PROFILE_SELECT).eq("user_id", userId).maybeSingle();
  if (!current) throw new ApiError("not_found", "Person not found");
  if (current.version === version) throw new ApiError("forbidden", "You don't have permission to change this");
  throw new ApiError("version_conflict", "Someone else saved a newer version", { current });
}

const IMAGE_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

/**
 * Read a small image upload sent as the raw request body (PUT with the file's
 * content type). SVG is refused on purpose (it can carry scripts).
 */
export async function readImageBody(req: Request, maxBytes: number): Promise<{ bytes: ArrayBuffer; type: string; ext: string }> {
  const type = (req.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  const ext = IMAGE_TYPES[type];
  if (!ext) throw new ApiError("bad_request", "Use a PNG, JPG, WebP or GIF image");
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > maxBytes) throw new ApiError("payload_too_large", `Images must be under ${Math.round(maxBytes / 1024)} KB`);
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength === 0) throw new ApiError("bad_request", "The image is empty");
  if (bytes.byteLength > maxBytes) throw new ApiError("payload_too_large", `Images must be under ${Math.round(maxBytes / 1024)} KB`);
  if (!looksLike(new Uint8Array(bytes.slice(0, 12)), ext)) throw new ApiError("bad_request", "That file doesn't look like the image type it claims");
  return { bytes, type, ext };
}

function looksLike(b: Uint8Array, ext: string): boolean {
  if (ext === "png") return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  if (ext === "jpg") return b[0] === 0xff && b[1] === 0xd8;
  if (ext === "gif") return b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46;
  if (ext === "webp") return b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45;
  return false;
}

/** Like must(), but typed for PostgREST's success | failure union: returns the row or throws (error / not found). */
export function got<T>(r: { data: T; error: { code?: string; message?: string } | null }, notFoundMsg = "Not found"): NonNullable<T> {
  if (r.error) throw fromDbError(r.error);
  if (r.data === null || r.data === undefined) throw new ApiError("not_found", notFoundMsg);
  return r.data as NonNullable<T>;
}

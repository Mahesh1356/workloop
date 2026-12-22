import "server-only";
import { z } from "zod";
import type { Db } from "@/lib/server/supabase";
import { ApiError, forbidden, fromDbError, notFound } from "@/lib/api/errors";

/** Map errors raised by the planning SQL functions (custom SQLSTATEs) to API errors. */
export function planningError(e: { code?: string; message?: string; details?: string | null }): ApiError {
  switch (e.code) {
    case "WL404":
      return new ApiError("not_found", e.message ?? "Not found");
    case "WL409":
      return new ApiError("conflict", e.message ?? "Conflict");
    case "WL400":
      return new ApiError("bad_request", e.message ?? "Invalid request");
    case "42501":
      return new ApiError("forbidden", e.message && !/policy/i.test(e.message) ? e.message : "You don't have access to this");
    default:
      return fromDbError(e);
  }
}

export function rpcData<T>(r: { data: T | null; error: { code?: string; message?: string } | null }, notFoundMsg = "Not found"): T {
  if (r.error) throw planningError(r.error);
  if (r.data === null || r.data === undefined) throw notFound(notFoundMsg);
  return r.data;
}

export type PlanningProject = {
  id: string;
  key: string;
  name: string;
  method: "scrum" | "kanban";
  sprint_days: number;
  point_scale: number[];
  my_role: "admin" | "member" | "viewer" | null;
};

/** Resolve a project by key (or an old key alias). RLS hides projects the caller can't see -> 404. */
export async function loadProject(db: Db, key: string): Promise<PlanningProject> {
  const r = await db.rpc("planning_project", { p_key: key }).maybeSingle();
  if (r.error) throw planningError(r.error);
  if (!r.data) throw notFound("Project not found");
  return r.data as PlanningProject;
}

export function requireEditor(p: { my_role: string | null }, msg = "You don't have permission to change planning in this project") {
  if (p.my_role !== "admin" && p.my_role !== "member") throw forbidden(msg);
}

/** Plain date (YYYY-MM-DD) -> the stored sprint moment (00:00 UTC of that day). */
export const dayToTs = (d: string) => `${d}T00:00:00Z`;

export const keyParams = z.object({ key: z.string().trim().min(1).max(12) });
export const idParams = z.object({ id: z.uuid() });
export const plainDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

/** Like must(), typed non-null: throws 404 when the row isn't visible. */
export function one<R extends { data: unknown; error: { code?: string; message?: string } | null }>(r: R, notFoundMsg = "Not found"): NonNullable<R["data"]> {
  if (r.error) throw r.error.code === "PGRST116" ? notFound(notFoundMsg) : planningError(r.error);
  if (r.data === null || r.data === undefined) throw notFound(notFoundMsg);
  return r.data as NonNullable<R["data"]>;
}

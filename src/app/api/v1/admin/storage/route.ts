import { route } from "@/lib/api/route";
import { must } from "../../uploads/_lib/files";

/** Supabase Free plan limits we compare against. */
const LIMITS = { database_bytes: 500 * 1024 * 1024, storage_bytes: 1024 * 1024 * 1024, file_bytes: 50 * 1024 * 1024 };

/** Database and file storage usage (admins only; the SQL function checks too). */
export const GET = route({ auth: "admin", perm: "media.manage" }, async ({ db }) => {
  const stats = must(await db.rpc("storage_stats"));
  return { ...(stats as Record<string, unknown>), limits: LIMITS, plan: "free" };
});

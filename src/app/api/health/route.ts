import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";

/** Health check: database reachable. No private data. */
export const GET = route({ auth: "public" }, async ({ service }) => {
  const { error } = await service().from("schema_migrations").select("version", { head: true, count: "exact" });
  if (error) throw new ApiError("internal", "Database unreachable");
  return { ok: true, version: process.env.NEXT_PUBLIC_WORKLOOP_VERSION ?? "0.1.0", time: new Date().toISOString() };
});

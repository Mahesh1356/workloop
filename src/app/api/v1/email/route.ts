import { route } from "@/lib/api/route";
import { loadEmail } from "@/lib/server/email/store";

/**
 * Whether the workspace has email, for any signed-in person (the project
 * Integrations tab shows it). No server details.
 */
export const GET = route({}, async () => {
  const c = await loadEmail();
  return { connected: !!c, enabled: c?.enabled ?? false, status: c?.status ?? null, from_name: c?.from_name ?? null };
});

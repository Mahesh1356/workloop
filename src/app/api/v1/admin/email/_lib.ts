import "server-only";
import type { EmailConnection } from "@/lib/server/email/store";

/** What the settings page sees: never the password, only whether one is saved. */
export function emailView(c: EmailConnection | null) {
  if (!c) return { connected: false as const, version: 0 };
  return {
    connected: true as const,
    enabled: c.enabled,
    preset: c.preset,
    host: c.host,
    port: c.port,
    username: c.username,
    has_password: !!c.password,
    from_name: c.from_name,
    from_address: c.from_address,
    status: c.status,
    last_error: c.last_error,
    last_checked_at: c.last_checked_at,
    failing_since: c.failing_since,
    version: c.version,
    updated_at: c.updated_at,
  };
}

import "server-only";
import { createServiceClient } from "@/lib/server/supabase";
import { seal, unseal } from "@/lib/server/seal";
import type { SmtpSettings } from "./smtp";

/** The workspace's email connection as saved (password decrypted; server only). */
export type EmailConnection = Omit<SmtpSettings, "password"> & {
  password: string | null;
  enabled: boolean;
  preset: string;
  status: "ok" | "failing";
  last_error: string | null;
  last_checked_at: string | null;
  failing_since: string | null;
  version: number;
  updated_at: string | null;
};

/** The saved connection, or null when email isn't set up. */
export async function loadEmail(): Promise<EmailConnection | null> {
  const svc = createServiceClient();
  const [{ data: row, error }, { data: sec, error: e2 }] = await Promise.all([
    svc.from("email_connection").select("*").eq("id", true).maybeSingle(),
    svc.from("email_connection_secrets").select("sealed").eq("id", true).maybeSingle(),
  ]);
  if (error) throw error;
  if (e2) throw e2;
  if (!row) return null;
  let password: string | null = null;
  if (sec?.sealed) {
    try {
      password = unseal(sec.sealed);
    } catch {
      password = null; // WORKLOOP_SECRET changed: the admin enters the password again
    }
  }
  return {
    enabled: row.enabled,
    preset: row.preset,
    host: row.host,
    port: row.port as 465 | 587,
    username: row.username,
    password,
    from_name: row.from_name,
    from_address: row.from_address,
    status: row.status as "ok" | "failing",
    last_error: row.last_error,
    last_checked_at: row.last_checked_at,
    failing_since: row.failing_since,
    version: row.version,
    updated_at: row.updated_at,
  };
}

export type EmailSettingsInput = Omit<SmtpSettings, "password"> & { preset: string; enabled: boolean; password: string };

/**
 * Saves checked settings. `version` must match what the admin started from
 * (0 when there was nothing); returns "conflict" otherwise.
 */
export async function saveEmail(s: EmailSettingsInput, userId: string, version: number): Promise<"ok" | "conflict"> {
  const svc = createServiceClient();
  const current = await loadEmail();
  if ((current?.version ?? 0) !== version) return "conflict";
  const row = {
    enabled: s.enabled,
    preset: s.preset,
    host: s.host,
    port: s.port,
    username: s.username,
    from_name: s.from_name,
    from_address: s.from_address,
    status: "ok",
    last_error: null,
    last_checked_at: new Date().toISOString(),
    failing_since: null,
    updated_by: userId,
  };
  if (!current) {
    const { error } = await svc.from("email_connection").insert({ id: true, ...row });
    if (error) {
      if (error.code === "23505") return "conflict";
      throw error;
    }
  } else {
    const { data, error } = await svc.from("email_connection").update(row).eq("id", true).eq("version", version).select("id");
    if (error) throw error;
    if (!data?.length) return "conflict";
  }
  const { error: se } = await svc.from("email_connection_secrets").upsert({ id: true, sealed: seal(s.password) });
  if (se) throw se;
  return "ok";
}

/**
 * Records a check or delivery result. A permanent failure marks the connection failing,
 * which pauses sending, and the first one tells the workspace's admins in the app.
 */
export async function recordEmailResult(r: { ok: true } | { ok: false; message: string; permanent: boolean }): Promise<void> {
  const svc = createServiceClient();
  const now = new Date().toISOString();
  if (r.ok) {
    await svc.from("email_connection").update({ status: "ok", last_error: null, failing_since: null, last_checked_at: now }).eq("id", true);
    return;
  }
  const current = await loadEmail();
  if (!current) return;
  await svc
    .from("email_connection")
    .update({
      last_error: r.message.slice(0, 500),
      last_checked_at: now,
      ...(r.permanent ? { status: "failing", failing_since: current.failing_since ?? now } : {}),
    })
    .eq("id", true);
  if (r.permanent && current.status !== "failing") await tellAdmins(svc, r.message);
}

/** An in-app notification (and browser push) for each admin: "Email sending stopped". */
async function tellAdmins(svc: ReturnType<typeof createServiceClient>, reason: string): Promise<void> {
  const { data: admins } = await svc.from("profiles").select("user_id").in("workspace_role", ["owner", "admin"]).is("deactivated_at", null);
  if (!admins?.length) return;
  await svc.from("notifications").insert(
    admins.map((a) => ({
      user_id: a.user_id,
      kind: "email_failing",
      entity_type: "email",
      entity_id: a.user_id,
      title: `Notification emails are paused: ${reason}`.slice(0, 300),
    })),
  );
}

/** Turns email on or off without touching the settings. */
export async function setEmailEnabled(enabled: boolean, version: number): Promise<"ok" | "conflict" | "missing"> {
  const svc = createServiceClient();
  const { data, error } = await svc.from("email_connection").update({ enabled }).eq("id", true).eq("version", version).select("id");
  if (error) throw error;
  if (data?.length) return "ok";
  return (await loadEmail()) ? "conflict" : "missing";
}

/** Disconnects: removes the settings and the password. */
export async function deleteEmail(): Promise<void> {
  const svc = createServiceClient();
  const { error } = await svc.from("email_connection").delete().eq("id", true);
  if (error) throw error;
}
